// Roster builder: scores a past college meet again with recruits added. The rules are in docs/what-if.md.

import { linesOf } from './data.js';
import { fullName, parseEvent } from './format.js';

/** What a rolling start saves a relay swimmer after the first leg. */
const ROLLING_START = 45;
const MEDLEY = ['back', 'breast', 'fly', 'free'];

const sum = (list) => list.reduce((a, b) => a + b, 0);
const pick = (from, keys) => Object.fromEntries(keys.filter((key) => from[key]).map((key) => [key, from[key]]));

/** "400-medley-relay-Y" -> ["100-back", "100-breast", "100-fly", "100-free"] */
export function relayLegs(relay) {
  const { distance, stroke } = parseEvent(relay);
  return MEDLEY.map((own) => `${distance / 4}-${stroke.startsWith('medley') ? own : 'free'}`);
}
const relayTime = (legs) => sum(legs) - ROLLING_START * (legs.length - 1);

// ---------- the meet ----------

export const meetsFor = (store, teamId) =>
  store.college.meets.filter((meet) => meet.teams.includes(teamId))
    .sort((a, b) => (b.kind === 'championship') - (a.kind === 'championship') || b.start.localeCompare(a.start));

/** A swimmer with only the times this meet can use. Relay legs may have times of their own. */
const entrant = (scenario, person, { recruit, year, times, legTimes = times }) => ({
  id: person.id, name: fullName(person), recruit, year,
  times: pick(times, scenario.events),
  legs: Object.fromEntries(scenario.relays.flatMap(relayLegs).filter((leg) => legTimes[`${leg}-Y`]).map((leg) => [leg, legTimes[`${leg}-Y`]])),
});

/** Which college years will have graduated before this high school class arrives. */
export const gradOf = (store, year) => store.college.season + 1 + ['SR', 'JR', 'SO', 'FR'].indexOf(year);
export const goneBy = (store, grad) => ['FR', 'SO', 'JR', 'SR'].filter((year) => gradOf(store, year) <= grad);

/** The meet as it was, without the coach's own entries or the years in `gone`. `team` and `meet` stay ids. */
export function makeScenario(store, { team, gender, meet, gone }) {
  const { college } = store;
  const { rules, teams } = college.meetById.get(meet);
  const swims = college.results.filter((r) => r[0] === meet && college.swimmerById.get(r[1]).g === gender);
  const relays = college.relays.filter((r) => r[0] === meet && r[2] === gender);
  const offered = new Set(swims.map(([, , event]) => event));
  const scenario = {
    team, gender, meet, rules,
    teams: teams.map((id) => ({ team: id, name: college.teamById.get(id).name })),
    events: store.events.filter((event) => offered.has(event)),
    relays: [...new Set(relays.map(([, , , event]) => event))],
  };

  const swum = new Map();
  for (const [, id, event, time] of swims) swum.set(id, { ...swum.get(id), [event]: time });
  const squads = new Map(teams.map((id) => [id, []]));
  for (const s of college.swimmers) {
    if (s.g !== gender || !squads.has(s.team) || gone.includes(s.year)) continue;
    const fifties = Object.fromEntries(MEDLEY.map((stroke) => [`50-${stroke}-Y`, s.fifties[stroke]]));
    const times = { ...college.bests.get(s.id), ...swum.get(s.id) };
    squads.get(s.team).push(entrant(scenario, s, { recruit: false, year: s.year, times, legTimes: { ...times, ...fifties } }));
  }

  scenario.squad = squads.get(team);
  const staying = new Map([...squads].flatMap(([id, squad]) => (id === team ? [] : squad.map((s) => [s.id, { ...s, team: id }]))));
  scenario.rivals = Object.fromEntries(scenario.events.map((event) => [event, []]));
  for (const [, id, event, time] of swims) {
    const s = staying.get(id);
    if (s) scenario.rivals[event].push({ id, name: s.name, team: s.team, time });
  }
  scenario.rivalRelays = Object.fromEntries(scenario.relays.map((event) => [event, []]));
  const entries = new Map();
  for (const id of [...swims.map((r) => r[1]), ...relays.flatMap((r) => r[4])]) entries.set(id, (entries.get(id) ?? 0) + 1);
  for (const relay of relays) {
    if (relay[1] === team) continue;
    const refilled = refill(relay, squads.get(relay[1]), entries, rules.total);
    if (refilled) scenario.rivalRelays[relay[3]].push({ team: relay[1], name: college.teamById.get(relay[1]).name, ...refilled });
  }
  return scenario;
}

/**
 * A rival relay with its fastest remaining swimmers in place of anyone who left, or null when nobody can swim a leg.
 * `entries` counts each swimmer's events at the meet, and grows here so swimmers under `most` are asked first.
 */
function refill([, , , event, ids, times], squad, entries, most) {
  const members = ids.map((id) => squad.find((s) => s.id === id));
  const legs = [...times];
  for (const [i, leg] of relayLegs(event).entries()) {
    if (members[i]) continue;
    const able = squad.filter((s) => s.legs[leg] && !members.includes(s));
    if (!able.length) return null;
    const rested = able.filter((s) => (entries.get(s.id) ?? 0) < most);
    // With everyone at the limit, a rival would give up a race before a whole relay, so the fastest swims it.
    const free = rested.length ? rested : able;
    members[i] = free.reduce((best, s) => (s.legs[leg] < best.legs[leg] ? s : best));
    legs[i] = members[i].legs[leg] - (i ? ROLLING_START : 0);
  }
  for (const { id } of members) if (!ids.includes(id)) entries.set(id, (entries.get(id) ?? 0) + 1);
  return { members: members.map(({ id, name }) => ({ id, name })), time: sum(legs) };
}

/** A recruit's `year` is the year they finish high school. */
export function withRecruits(scenario, store, recruitIds) {
  const recruits = [...new Set(recruitIds)].map((id) => store.swimmerById.get(id)).filter((s) => s?.g === scenario.gender);
  return {
    ...scenario,
    squad: [...scenario.squad, ...recruits.map((s) => {
      const times = Object.fromEntries(linesOf(store, s).map((line) => [line.event, line.best.time]));
      return entrant(scenario, s, { recruit: true, year: s.grad, times });
    })],
  };
}

// ---------- lineups ----------

const emptyLineup = (scenario) => ({
  events: Object.fromEntries(scenario.events.map((event) => [event, []])),
  relays: Object.fromEntries(scenario.relays.map((event) => [event, [null, null, null, null]])),
});

/** Putting someone on a relay leg replaces whoever has it, so a taken leg is not a reason to refuse. */
export function refusal(scenario, lineup, id, event, leg) {
  const { rules } = scenario;
  const swimmer = scenario.squad.find((s) => s.id === id);
  if (!swimmer) return 'Not on this team';
  const relay = scenario.relays.includes(event);
  if (!relay && !scenario.events.includes(event)) return 'Not an event at this meet';
  if (!(relay ? swimmer.legs[relayLegs(event)[leg]] : swimmer.times[event])) return 'No time to use';
  const entered = lineup[relay ? 'relays' : 'events'][event] ?? [];
  if (entered.includes(id)) return relay ? 'Already in this relay' : 'Already in this event';
  const uses = (group) => Object.values(group).filter((ids) => ids.includes(id)).length;
  const individual = uses(lineup.events);
  if (!relay && individual >= rules.individual) return `Already in ${rules.individual} individual events`;
  if (individual + uses(lineup.relays) >= rules.total) return `Already in ${rules.total} events`;
  if (!relay && rules.perEvent && entered.length >= rules.perEvent) return `Already ${rules.perEvent} from this team`;
  return null;
}

/** Adds entries one at a time and skips any that is refused. Relays go first, since they score the most. */
export function cleanLineup(scenario, lineup) {
  const clean = emptyLineup(scenario);
  const list = (group, event) => (Array.isArray(lineup?.[group]?.[event]) ? lineup[group][event] : []);
  for (const event of scenario.relays) {
    list('relays', event).slice(0, 4).forEach((id, leg) => {
      if (!refusal(scenario, clean, id, event, leg)) clean.relays[event][leg] = id;
    });
  }
  for (const event of scenario.events) {
    for (const id of list('events', event)) if (!refusal(scenario, clean, id, event)) clean.events[event].push(id);
  }
  return clean;
}

// ---------- scoring ----------

/** Points for each of `tied` swimmers who finish level behind `faster` others: they split the places they fill. */
const split = (points, faster, tied) => sum(points.slice(faster, faster + tied)) / tied;

function rank(entries, points) {
  const sorted = [...entries].sort((a, b) => a.time - b.time);
  return sorted.map((entry) => {
    const faster = sorted.findIndex((e) => e.time === entry.time);
    const tied = sorted.filter((e) => e.time === entry.time).length;
    return { ...entry, place: faster + 1, points: split(points, faster, tied) };
  });
}

function rankEvent(scenario, lineup, event) {
  const own = (lineup.events[event] ?? []).map((id) => {
    const { name, times } = scenario.squad.find((s) => s.id === id);
    return { id, name, team: scenario.team, time: times[event] };
  });
  return rank([...own, ...scenario.rivals[event]], scenario.rules.points);
}

function rankRelay(scenario, lineup, event) {
  const members = (lineup.relays[event] ?? []).map((id) => scenario.squad.find((s) => s.id === id));
  const own = members.length === 4 && members.every(Boolean) ? [{
    team: scenario.team, name: scenario.teams.find((t) => t.team === scenario.team).name,
    members: members.map(({ id, name }) => ({ id, name })),
    time: relayTime(relayLegs(event).map((leg, i) => members[i].legs[leg])),
  }] : [];
  return rank([...own, ...scenario.rivalRelays[event]], scenario.rules.relayPoints);
}

/** The whole meet with a clean lineup. Relay `members` are [{ id, name }] in swimming order. */
export function scoreMeet(scenario, lineup) {
  const events = Object.fromEntries(scenario.events.map((event) => [event, rankEvent(scenario, lineup, event)]));
  const relays = Object.fromEntries(scenario.relays.map((event) => [event, rankRelay(scenario, lineup, event)]));
  const totals = new Map(scenario.teams.map(({ team }) => [team, 0]));
  for (const { team, points } of [events, relays].flatMap((group) => Object.values(group).flat())) totals.set(team, totals.get(team) + points);
  // Thirds of a point do not add up exactly, and level teams must stay level.
  const scored = scenario.teams.map((t) => ({ ...t, points: Math.round(totals.get(t.team) * 1e6) / 1e6 }));
  const standings = scored.sort((a, b) => b.points - a.points)
    .map((t) => ({ ...t, place: 1 + scored.filter((other) => other.points > t.points).length }));
  const { points, place } = standings.find((t) => t.team === scenario.team);
  return { standings, points, place, events, relays };
}

/** `recruit` is an entry of a squad made by withRecruits, though not always this scenario's. */
export const placings = (scenario, lineup, recruit) => placingsIn(scenario, fieldTimes(scenario, lineup), recruit);

const fieldTimes = (scenario, lineup) => scenario.events.map((event) => [event, rankEvent(scenario, lineup, event)]);

function placingsIn(scenario, fields, recruit) {
  return fields.filter(([event]) => recruit.times[event]).map(([event, field]) => {
    const time = recruit.times[event];
    const others = field.filter((e) => e.id !== recruit.id);
    const faster = others.filter((e) => e.time < time).length;
    const tied = others.filter((e) => e.time === time).length + 1;
    return { event, time, place: faster + 1, points: split(scenario.rules.points, faster, tied) };
  }).sort((a, b) => b.points - a.points || a.place - b.place);
}

/** The recruits, as squad entries, who would score the most in this lineup. */
export function suggestions(scenario, lineup, recruits, n) {
  const fields = fieldTimes(scenario, lineup);
  return recruits.map((recruit) => {
    const best = placingsIn(scenario, fields, recruit).slice(0, 3);
    return { recruit, points: sum(best.map((p) => p.points)), best };
  }).filter((s) => s.points > 0).sort((a, b) => b.points - a.points).slice(0, n);
}

/** `before` and `after` are lineups. Points are from individual events only. Biggest gain first, biggest loss last. */
export function whatChanged(before, after, scenario) {
  const individual = (lineup) => {
    const swims = Object.entries(scoreMeet(scenario, lineup).events).flatMap(([event, field]) => field.map((e) => ({ ...e, event })));
    return ({ id }) => {
      const own = swims.filter((e) => e.id === id);
      return { events: own.map((e) => e.event), points: sum(own.map((e) => e.points)) };
    };
  };
  const [was, now] = [individual(before), individual(after)];
  return scenario.squad.map((s) => ({ id: s.id, name: s.name, recruit: s.recruit, before: was(s), after: now(s) }))
    .filter((c) => c.before.points !== c.after.points || c.before.events.join() !== c.after.events.join())
    .sort((a, b) => (b.after.points - b.before.points) - (a.after.points - a.before.points));
}

// ---------- automatic lineup ----------

/** Points are multiplied by this, which every tie of up to ten divides, so the search adds whole numbers. */
const WHOLE = 2520;

/** Where in the lists of events and relays each search starts, since a different start can end in a better lineup. */
const STARTS = [0, 1, 2, 3, 4];

/**
 * Finds the entries that score the most. Recruits join one at a time. The last answer with the new recruit added is
 * improved, fresh searches are run beside it, and the best is kept, so one more recruit can never lower the points.
 */
export function automaticLineup(scenario, pins = {}) {
  const pinned = new Map(Object.entries(pins ?? {}).filter(([, events]) => Array.isArray(events)).map(([id, events]) => [Number(id), events]));
  const asked = scenario.events.map((event) => [event, [...pinned.keys()].filter((id) => pinned.get(id).includes(event))]);
  const start = startSearch(scenario, cleanLineup(scenario, { events: Object.fromEntries(asked) }), pinned);
  const joining = scenario.squad.map((_, s) => s).filter((s) => !start.active.includes(s));
  let best = bestOf(freshSearches(start, start.active));
  for (const s of joining) {
    const active = [...best.active, s];
    best = bestOf([{ ...best, active }, ...freshSearches(start, active)]);
  }
  return readSearch(scenario, best);
}

/** Swimmers become positions in the squad. Lists of them are replaced, never changed, so an old state is cheap to keep. */
function startSearch(scenario, lineup, pinned) {
  const { rules, squad } = scenario;
  const fixed = squad.map((s) => pinned.has(s.id));
  const own = (event) => lineup.events[event].map((id) => squad.findIndex((s) => s.id === id))
    .sort((a, b) => squad[a].times[event] - squad[b].times[event]);
  const events = scenario.events.map((event) => {
    const rivals = scenario.rivals[event].map((r) => r.time);
    const faster = squad.map((s) => rivals.filter((r) => r < s.times[event]).length);
    // Someone behind enough rivals can never score here, so they count as having no time (0), which saves a lot of work.
    const times = squad.map((s, i) => ((fixed[i] || faster[i] < rules.points.length) && s.times[event]) || 0);
    return { event, times, on: own(event), faster, tied: times.map((time) => rivals.filter((r) => r === time).length + 1) };
  });
  return {
    rules: { ...rules, perEvent: rules.perEvent ?? Infinity }, fixed, events,
    relays: scenario.relays.map((event) => ({
      event, legs: relayLegs(event).map((leg) => squad.map((s) => s.legs[leg] ?? 0)),
      rivals: scenario.rivalRelays[event].map((r) => r.time), points: rules.relayPoints, four: null, worth: 0,
    })),
    mostRelays: squad.map((_, s) => rules.total - events.filter((e) => e.on.includes(s)).length),
    active: squad.map((_, s) => s).filter((s) => fixed[s] || !squad[s].recruit),
  };
}

const freshSearches = (start, active) => STARTS.map((turn) => {
  const turned = (list) => [...list.slice(turn), ...list.slice(0, turn)].map((item) => ({ ...item }));
  const search = { ...start, active, events: turned(start.events), relays: turned(start.relays) };
  for (const relay of search.relays) setFour(relay, fastestFour(search, relay, { easy: true }));
  return search;
});

function bestOf(searches) {
  searches.forEach(improve);
  return searches.reduce((best, search) => (total(search) > total(best) ? search : best));
}

function readSearch(scenario, search) {
  const lineup = emptyLineup(scenario);
  const id = (s) => scenario.squad[s].id;
  for (const { event, on } of search.events) lineup.events[event] = on.map(id);
  for (const { event, worth, four } of search.relays) if (worth) lineup.relays[event] = four.map(id);
  return lineup;
}

const without = (list, s) => list.filter((other) => other !== s);
const relayCount = (search, s) => search.relays.filter((r) => r.four?.includes(s)).length;
const total = (search) => sum(search.events.map((e) => teamPoints(search, e, e.on))) + sum(search.relays.map((r) => r.worth));

/** Adds a swimmer to an event's teammates, who are always kept fastest first. */
function joined({ times }, on, s) {
  const at = on.findIndex((mate) => times[mate] > times[s]);
  return at < 0 ? [...on, s] : [...on.slice(0, at), s, ...on.slice(at)];
}

/** What these teammates score together in one event. */
function teamPoints({ rules }, { times, faster, tied }, on) {
  let points = 0;
  for (let first = 0, next; first < on.length; first = next) {
    const s = on[first];
    for (next = first + 1; next < on.length && times[on[next]] === times[s];) next++;
    const mates = next - first;
    const level = tied[s] + mates - 1;
    const ahead = faster[s] + first;
    points += level === 1 ? WHOLE * (rules.points[ahead] ?? 0) : mates * Math.round(WHOLE * split(rules.points, ahead, level));
  }
  return points;
}
const gain = (search, event, others, s) => teamPoints(search, event, joined(event, others, s)) - teamPoints(search, event, others);

function relayWorth(relay, four) {
  if (!four) return 0;
  const time = relayTime(four.map((s, leg) => relay.legs[leg][s]));
  const faster = relay.rivals.filter((r) => r < time).length;
  const tied = relay.rivals.filter((r) => r === time).length + 1;
  return Math.round(WHOLE * split(relay.points, faster, tied));
}
function setFour(relay, four) {
  relay.four = four;
  relay.worth = relayWorth(relay, four);
}

/** The fastest relay, or null when nobody can swim a leg. `easy` leaves out anyone who would give up points of their own. */
function fastestFour(search, relay, { easy, skip } = {}) {
  const free = search.active.filter((s) => {
    const others = relayCount(search, s) - Boolean(relay.four?.includes(s));
    if (s === skip || others >= search.mostRelays[s]) return false;
    const room = roomFor(search, others + 1);
    return !easy || search.fixed[s] || room === roomFor(search, others) || eventOptions(search, s).length <= room;
  });
  // Four choices a leg are enough, as the other legs can take only three of them.
  const choices = relay.legs.map((times) => free.filter((s) => times[s]).sort((a, b) => times[a] - times[b]).slice(0, 4));
  let best = null;
  let least = Infinity;
  const extend = (four, time) => {
    if (time >= least) return;
    if (four.length === 4) [best, least] = [four, time];
    else for (const s of choices[four.length]) if (!four.includes(s)) extend([...four, s], time + relay.legs[four.length][s]);
  };
  extend([], 0);
  return best;
}

function improve(search) {
  do {
    while (search.active.filter((s) => chooseEvents(search, s)).length);
  } while (trade(search) || changeRelay(search));
}

const roomFor = ({ rules }, relays) => Math.min(rules.individual, rules.total - relays);

/** The events where one swimmer adds points while everyone else stays put, best first. */
function eventOptions(search, s) {
  const { rules, events } = search;
  const options = [];
  for (const event of events) {
    if (!event.times[s]) continue;
    const others = without(event.on, s);
    if (others.length >= rules.perEvent) continue;
    const points = gain(search, event, others, s);
    if (points > 0) options.push({ event, points, now: event.on.includes(s) });
  }
  // On equal points the swimmer keeps the event they have, so the search always ends.
  return options.sort((a, b) => b.points - a.points || b.now - a.now);
}

/** Gives one swimmer their best events. Returns whether anything changed. */
function chooseEvents(search, s) {
  if (search.fixed[s]) return false;
  const { events } = search;
  const chosen = eventOptions(search, s).slice(0, roomFor(search, relayCount(search, s))).map((o) => o.event);
  const changes = events.filter((event) => event.on.includes(s) !== chosen.includes(event));
  for (const event of changes) event.on = event.on.includes(s) ? without(event.on, s) : joined(event, event.on, s);
  return changes.length > 0;
}

/** Puts one swimmer in a teammate's place, if the points go up once the teammate has their next best event. */
function trade(search) {
  const { events, fixed, active } = search;
  const options = new Map(active.map((s) => [s, eventOptions(search, s)]));
  for (const event of events) for (const out of event.on) {
    if (fixed[out]) continue;
    const rest = without(event.on, out);
    const now = teamPoints(search, event, event.on);
    const short = teamPoints(search, event, rest);
    const next = options.get(out).filter((o) => !o.now);
    for (const into of active) {
      if (fixed[into] || !event.times[into] || event.on.includes(into)) continue;
      const filled = teamPoints(search, event, joined(event, rest, into));
      if (filled === short) continue;
      const entered = options.get(into).filter((o) => o.now);
      const full = entered.length >= roomFor(search, relayCount(search, into));
      for (const left of full ? entered : [null]) {
        const goes = nextEvent(search, out, next, left?.event, into);
        if (filled - now - (left?.points ?? 0) + (goes?.points ?? 0) <= 0) continue;
        event.on = joined(event, rest, into);
        if (left) left.event.on = without(left.event.on, into);
        if (goes) goes.event.on = joined(goes.event, goes.event.on, out);
        return true;
      }
    }
  }
  return false;
}

/** The best event for `out` to go to, counting the place that `into` leaves in the event `left`. */
function nextEvent(search, out, next, left, into) {
  const other = next.find((o) => o.event !== left);
  if (!left || !left.times[out] || left.on.includes(out)) return other;
  const points = gain(search, left, without(left.on, into), out);
  return points > (other?.points ?? 0) ? { event: left, points } : other;
}

/** Drops or rebuilds one relay, if the points go up once the swimmers it touches choose events again. */
function changeRelay(search) {
  const { events, relays } = search;
  const before = total(search);
  const swimming = events.map((e) => e.on);
  for (const relay of relays) {
    const { four } = relay;
    // A slower relay can only pay when it leaves someone room for one more event of their own.
    const held = (four ?? []).filter((s) => roomFor(search, relayCount(search, s)) < search.rules.individual);
    const others = held.map((skip) => fastestFour(search, relay, { skip }));
    for (const next of [fastestFour(search, relay, { easy: true }), fastestFour(search, relay), ...others, null]) {
      if (String(next) === String(four)) continue;
      setFour(relay, next);
      for (const s of new Set([...(four ?? []), ...(next ?? [])])) chooseEvents(search, s);
      if (total(search) > before) return true;
      setFour(relay, four);
      events.forEach((e, i) => { e.on = swimming[i]; });
    }
  }
  return false;
}
