// Loads the sample files and answers questions about one swimmer, team, meet or event.

import { parseEvent, seasonOf } from './format.js';

const DAY = 86400000;
const addDays = (iso, days) => new Date(Date.parse(iso) + days * DAY).toISOString().slice(0, 10);

function rows(csv) {
  return csv.trim().split('\n').slice(1).map((line) => line.split(','));
}
const numbers = (text) => (text ? text.split(' ').map(Number) : []);
const push = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));

const byId = (list) => new Map(list.map((item) => [item.id, item]));

export function buildStore(core, swimsCsv, relaysCsv) {
  const store = {
    ...core,
    swimmerById: byId(core.swimmers), teamById: byId(core.teams), meetById: byId(core.meets),
    swimsOf: new Map(), swimsAt: new Map(), relaysAt: new Map(), relaysOfTeam: new Map(), relaysOfSwimmer: new Map(),
    swimCount: 0, events: [], lines: new Map(), legEvents: [], legs: new Map(), scores: new Map(), cache: new Map(),
  };
  for (const course of ['Y', 'L']) for (const event of Object.keys(core.reference[course])) store.events.push(`${event}-${course}`);

  for (const [swimmer, meet, event, round, offset, heat, lane, place, seed, time, splits] of rows(swimsCsv)) {
    const swim = {
      id: store.swimCount++, swimmer: store.swimmerById.get(+swimmer), meet: store.meetById.get(+meet), event, round,
      heat: +heat, lane: +lane, place: +place, seed: seed ? +seed : null, time: +time, splits: numbers(splits),
    };
    swim.date = addDays(swim.meet.start, +offset);
    push(store.swimsOf, swim.swimmer.id, swim);
    push(store.swimsAt, swim.meet.id, swim);
  }
  for (const [meet, event, gender, team, place, time, members, legs] of rows(relaysCsv)) {
    const relay = {
      meet: store.meetById.get(+meet), event, gender, team: store.teamById.get(+team), place: +place, time: +time,
      members: numbers(members).map((id) => store.swimmerById.get(id)), legs: numbers(legs),
    };
    push(store.relaysAt, relay.meet.id, relay);
    push(store.relaysOfTeam, relay.team.id, relay);
    relay.members.forEach((s, leg) => push(store.relaysOfSwimmer, s.id, { ...relay, leg }));
  }
  buildCollege(store);
  useTeam(store, 1);
  buildLines(store);
  return store;
}

const fastest = (swims) => swims.reduce((best, s) => (!best || s.time < best.time ? s : best), null);

/** One swimmer's legal swims in one event, in date order, and how the best time moved. */
export function makeLine(store, event, list) {
  const best = fastest(list);
  const dropSince = (start) => {
    const before = fastest(list.filter((s) => s.date < start));
    return before && best.date >= start ? before.time - best.time : 0;
  };
  const first = fastest(list.filter((s) => seasonOf(s.date) === seasonOf(list[0].date)));
  const seasonStart = `${seasonOf(store.asOf)}-09-01`;
  const yearAgo = `${Number(store.asOf.slice(0, 4)) - 1}${store.asOf.slice(4)}`;
  return {
    event, swims: list, best, points: points(store, best),
    drop: { season: dropSince(seasonStart), year: dropSince(yearAgo), career: first.time - best.time },
    fade: fade(list),
  };
}

function buildLines(store) {
  const linesFrom = (swims) => {
    const events = new Map();
    for (const swim of swims) if (swim.place) push(events, swim.event, swim);
    return new Map([...events].map(([event, list]) => [event, makeLine(store, event, list)]));
  };
  // Relay legs are kept apart: most have a rolling start, so they are not comparable with races.
  for (const [id, relays] of store.relaysOfSwimmer) store.legs.set(id, linesFrom(relays.map((r) => legSwim(store, id, r))));
  store.legEvents = [...new Set([...store.legs.values()].flatMap((lines) => [...lines.keys()]))].sort();

  for (const [id, swims] of store.swimsOf) {
    const lines = linesFrom(swims);
    store.lines.set(id, lines);
    // Events no college meet offers, such as the 50 back, do not count toward the recruit score.
    const counts = (event) => event === '1000-free-Y' || event in store.program.cuts.M;
    const top = [...lines.values()].filter((l) => counts(l.event)).sort((a, b) => b.points - a.points).slice(0, 3);
    store.scores.set(id, top.length ? Math.round(top.reduce((sum, l) => sum + l.points, 0) / top.length) : 0);
  }
}

const MEDLEY = ['back', 'breast', 'fly', 'free'];
/** One swimmer's part of a relay, shaped like a swim. */
function legSwim(store, id, relay) {
  const { distance, stroke, course } = parseEvent(relay.event);
  const own = stroke.startsWith('medley') ? MEDLEY[relay.leg] : 'free';
  return {
    swimmer: store.swimmerById.get(id), meet: relay.meet, date: relay.meet.start, event: `${distance / 4}-${own}-leg-${course}`,
    place: relay.place, time: relay.legs[relay.leg], splits: [], relay: relay.event, leg: relay.leg,
  };
}

/** 1000 is the reference time for that event; the scale is cubed, like the points used in world swimming. */
export function points(store, swim) {
  const { distance, stroke, course } = parseEvent(swim.event);
  const reference = store.reference[course][`${distance}-${stroke.replace('-leg', '')}`][swim.swimmer.g === 'F' ? 1 : 0] * 100;
  return Math.round(1000 * (reference / swim.time) ** 3);
}

/** The laps a part covers, as [first, end) positions in a race's 50s, or null when the event has no such part. */
export function lapsOf(event, { which, size }) {
  const { distance, stroke } = parseEvent(event);
  if (stroke.includes('leg')) return null;
  const length = size === 'half' ? distance / 2 : size === 'im leg' ? (stroke === 'im' ? distance / 4 : 0) : size;
  const start = which === 'last' ? distance - length : (which - 1) * length;
  return length >= 50 && length < distance && length % 50 === 0 && start >= 0 && start + length <= distance
    ? [start / 50, (start + length) / 50] : null;
}
/** Time for one part of a race, or null. */
export function partTime(swim, part) {
  const laps = swim.splits.length ? lapsOf(swim.event, part) : null;
  return laps && swim.splits.slice(...laps).reduce((a, b) => a + b, 0);
}

/** How much slower the second half is than the first, as a share of the whole, over the last three swims. */
function fade(list) {
  const { stroke } = parseEvent(list[0].event);
  const recent = list.slice(-3).filter((s) => s.splits.length > 1 && s.splits.length % 2 === 0);
  if (stroke === 'im' || !recent.length) return null;
  const share = recent.map((s) => halves(s).difference / s.time);
  return share.reduce((a, b) => a + b, 0) / share.length;
}
export function halves(swim) {
  const middle = swim.splits.length / 2;
  const sum = (legs) => legs.reduce((a, b) => a + b, 0);
  const front = sum(swim.splits.slice(0, middle));
  return { front, back: swim.time - front, difference: swim.time - 2 * front };
}

export const lineOf = (store, swimmer, event) =>
  (event?.includes('-leg-') ? store.legs : store.lines).get(swimmer.id)?.get(event) ?? null;
export const linesOf = (store, swimmer) =>
  [...(store.lines.get(swimmer.id)?.values() ?? [])].sort((a, b) => b.points - a.points);
export const scoreOf = (store, swimmer) => store.scores.get(swimmer.id) ?? 0;

/** Everyone of one gender with a time in an event, fastest first. */
export function ranking(store, event, gender) {
  const key = `rank ${event} ${gender}`;
  if (!store.cache.has(key)) {
    const list = store.swimmers.filter((s) => s.g === gender).map((s) => lineOf(store, s, event)).filter(Boolean);
    store.cache.set(key, list.sort((a, b) => a.best.time - b.best.time));
  }
  return store.cache.get(key);
}
/** Share of same-event swimmers who fade more than this one: 90 means a strong finisher. */
export function finishRank(store, line) {
  if (line.fade === null) return null;
  const others = ranking(store, line.event, line.best.swimmer.g).filter((l) => l.fade !== null);
  if (others.length < 8) return null;
  return Math.round((100 * others.filter((l) => l.fade > line.fade).length) / (others.length - 1));
}
/** Share of the same high school class this swimmer is faster than. */
export function classRank(store, line) {
  const { g, grad } = line.best.swimmer;
  const others = ranking(store, line.event, g).filter((l) => l.best !== line.best && l.best.swimmer.grad === grad);
  if (others.length < 8) return null;
  return Math.round((100 * others.filter((l) => l.best.time > line.best.time).length) / others.length);
}
/** Average splits of up to 25 same-gender swimmers whose best is closest to this time. */
export function similarSplits(store, swim) {
  const near = ranking(store, swim.event, swim.swimmer.g)
    .filter((l) => l.best.swimmer !== swim.swimmer)
    .sort((a, b) => Math.abs(a.best.time - swim.time) - Math.abs(b.best.time - swim.time)).slice(0, 25);
  if (near.length < 5) return null;
  // Scaled to the same finishing time, so only the pacing differs.
  return swim.splits.map((_, i) =>
    (swim.time * near.reduce((sum, l) => sum + l.best.splits[i] / l.best.time, 0)) / near.length);
}
export function seasonBests(line) {
  const seasons = new Map();
  for (const swim of line.swims) {
    const year = seasonOf(swim.date);
    if (!seasons.has(year) || swim.time < seasons.get(year).time) seasons.set(year, swim);
  }
  return [...seasons].map(([year, swim], i, all) => ({ year, swim, change: i ? swim.time - all[i - 1][1].time : null }));
}
export function gradeBests(store, event, gender) {
  const grades = new Map([9, 10, 11, 12].map((g) => [g, new Map()]));
  for (const line of ranking(store, event, gender)) for (const swim of line.swims) {
    const grade = 12 - (swim.swimmer.grad - seasonOf(swim.date) - 1);
    const bests = grades.get(grade);
    if (bests) bests.set(swim.swimmer.id, Math.min(swim.time, bests.get(swim.swimmer.id) ?? Infinity));
  }
  return [...grades].map(([grade, bests]) => {
    const times = [...bests.values()].sort((a, b) => a - b);
    return { grade, swimmers: times.length, top: times[Math.floor(times.length * 0.1)], middle: times[Math.floor(times.length / 2)] };
  }).filter((g) => g.swimmers >= 5);
}

// ---------- the coach's own program ----------

function buildCollege(store) {
  const { teams, swimmers, meets, results } = store.college;
  const bests = new Map(swimmers.map((s) => [s.id, {}]));
  for (const [, swimmer, event, time] of results) {
    const times = bests.get(swimmer);
    times[event] = Math.min(time, times[event] ?? Infinity);
  }
  store.college = { ...store.college, teamById: byId(teams), swimmerById: byId(swimmers), meetById: byId(meets), bests };
}

/** Make one college team the program that recruits are compared with. */
export function useTeam(store, teamId) {
  const { conferences, teamById, swimmers, swimmerById, meets, results, bests } = store.college;
  const team = teamById.get(teamId);
  const championship = meets.findLast((m) => m.kind === 'championship' && m.conference === team.conference);
  const times = new Map();
  for (const [meet, swimmer, event, time] of results) {
    if (meet === championship.id) push(times, `${swimmerById.get(swimmer).g} ${event}`, time);
  }
  const cuts = { M: {}, F: {} };
  for (const g of ['M', 'F']) for (const event of store.events) {
    const field = times.get(`${g} ${event}`)?.sort((a, b) => a - b);
    if (field) cuts[g][event] = [field[7], field[15], field[23]]; // the last places in the A, B and C finals
  }
  store.program = {
    name: team.name, conference: conferences.find((c) => c.id === team.conference).name, cuts,
    roster: swimmers.filter((s) => s.team === teamId)
      .map((s) => ({ name: `${s.first} ${s.last}`, g: s.g, year: s.year, times: bests.get(s.id) })),
  };
  store.gaps = findGaps(store.program);
}

/** The best final a time would have made at the conference meet: "A", "B", "C" or null. */
export function finalFor(store, event, gender, time) {
  const cuts = store.program.cuts[gender][event];
  if (!cuts) return null;
  const index = cuts.findIndex((cut) => time <= cut);
  return index < 0 ? null : 'ABC'[index];
}
export const returningScorers = (program, gender, event) =>
  program.roster.filter((r) => r.g === gender && r.year !== 'SR' && r.times[event] <= program.cuts[gender][event][2])
    .sort((a, b) => a.times[event] - b.times[event]);

/** Events where fewer than two returning swimmers would score. */
function findGaps(program) {
  const gaps = {};
  for (const gender of ['M', 'F']) {
    gaps[gender] = Object.keys(program.cuts[gender]).filter((event) => returningScorers(program, gender, event).length < 2);
  }
  return gaps;
}

// ---------- loading ----------

/** A problem worth trying again without being asked. */
class Interrupted extends Error {}

/** Read one file, giving up when nothing arrives for `patience` milliseconds. */
async function download(file, bytes, patience, onBytes, fresh) {
  const controller = new AbortController();
  let timer;
  const wait = () => { clearTimeout(timer); timer = setTimeout(() => controller.abort(), patience); };
  const chunks = [];
  let received = 0;
  wait();
  try {
    const response = await fetch(file, { signal: controller.signal, cache: fresh ? 'reload' : 'no-cache' });
    if (response.status >= 500) throw new Interrupted(`The server answered with error ${response.status}`);
    if (!response.ok) throw new Error(`The sample data is missing (error ${response.status})`);
    for (const reader = response.body.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) break;
      wait();
      chunks.push(value);
      received += value.length;
      onBytes(received);
    }
  } catch (error) {
    if (controller.signal.aborted) throw new Interrupted('The sample data stopped arriving');
    // The browser reports a lost connection as a TypeError.
    throw error instanceof TypeError ? new Interrupted('The sample data could not be reached') : error;
  } finally {
    clearTimeout(timer);
  }
  const text = await new Blob(chunks).text();
  // Hotel and campus Wi-Fi can answer any address with their own sign-in page.
  if (/^\s*</.test(text)) throw new Error('A web page arrived instead of the sample data. This Wi-Fi may need you to sign in');
  // Half a file would still search, and wrongly report that nobody fits.
  if (bytes && received !== bytes) throw new Interrupted('Only part of the sample data arrived');
  return text;
}

/** The first file also says how big the other two are. */
function parseCore(text) {
  try {
    const core = JSON.parse(text);
    if (core.bytes.swims && core.bytes.relays && core.college) return core;
  } catch { /* cut short or out of date: both are reported below */ }
  throw new Interrupted('Only part of the sample data arrived');
}

/** Load everything. onProgress gets the bytes received and, once known, the bytes expected. */
export async function loadStore(onProgress, { patience = 10000, pauses = [500, 2000] } = {}) {
  const received = {};
  let total;
  const get = async (file, bytes, parse = (text) => text) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return parse(await download(file, bytes, patience, (n) => {
          received[file] = n;
          onProgress(Object.values(received).reduce((a, b) => a + b, 0), total);
        }, attempt > 0));
      } catch (error) {
        if (!(error instanceof Interrupted) || attempt === pauses.length) throw error;
        await new Promise((done) => { setTimeout(done, pauses[attempt]); });
      }
    }
  };
  const core = await get('data/core.json', undefined, parseCore);
  const { swims, relays } = core.bytes;
  total = received['data/core.json'] + swims + relays;
  return buildStore(core, ...await Promise.all([get('data/swims.csv', swims), get('data/relays.csv', relays)]));
}
