// The coach's Roster builder plan: checking what was saved, scoring it, and changing it.

import { useTeam } from './data.js';
import { seniorClass } from './format.js';
import { account, coachTeam, forgetRecruit, plans, saveCoach, savePlan, setStar, shortlist } from './saved.js';
import {
  automaticLineup, cleanLineup, goneBy, makeScenario, meetsFor, scoreMeet, suggestions, withRecruits,
} from './whatif.js';

export const LIMIT = 8;

// ---------- the coach ----------

/** Point every comparison in the app at this coach's team, or at the sample team when there is no coach. */
export function followCoach(store, teamId = coachTeam) {
  const known = store.college.teamById.has(teamId) ? teamId : 0;
  if (known !== coachTeam) saveCoach(known);
  useTeam(store, known || store.college.teams[0].id);
}

/** The signed-in coach, or the invented one picked from the demo menu. */
export const coachName = (store) => account?.coach.name ?? store.college.teamById.get(coachTeam).coach;

/** Recruits who have promised to swim elsewhere are not worth planning around. */
export const canRecruit = (store, s) => !s.commit || s.commit === store.college.teamById.get(coachTeam).name;

// ---------- the plan ----------

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const lists = (value) => Object.fromEntries(Object.entries(isObject(value) ? value : {}).filter(([, list]) => Array.isArray(list)));

/** Saved plans can be old, damaged or edited by hand, so nothing in them is trusted. */
export function cleanPlan(store, gender, grad, saved) {
  const raw = isObject(saved) ? saved : {};
  const meets = meetsFor(store, coachTeam);
  const meet = meets.find((m) => m.id === raw.meet) ?? meets[0];
  const fits = (s) => s?.g === gender && s.grad === grad && canRecruit(store, s);
  const recruits = [...new Set(Array.isArray(raw.recruits) ? raw.recruits : [])]
    .filter((id) => fits(store.swimmerById.get(id))).slice(0, LIMIT);
  // Kept for swimmers who are switched off, so their events are the same when they come back.
  const pins = Object.fromEntries(Object.entries(lists(raw.pins)).filter(([id]) => fits(store.swimmerById.get(Number(id))))
    .map(([id, events]) => [id, [...new Set(events)].filter((e) => store.lines.get(Number(id))?.has(e)).slice(0, meet.rules.individual)]));
  const lineup = isObject(raw.lineup) ? { events: lists(raw.lineup.events), relays: lists(raw.lineup.relays) } : null;
  return { meet: meet.id, everyone: raw.everyone === true, recruits, pins, manual: raw.manual === true && lineup !== null, lineup, madeFor: raw.madeFor };
}

export const genderOf = () => (plans[coachTeam]?.gender === 'M' ? 'M' : 'F');
/** The two high school classes a plan can be for: this year's seniors, then the juniors. */
export const classes = (store) => [seniorClass(store.asOf), seniorClass(store.asOf) + 1];
export const classOf = (store) => classes(store).find((y) => y === plans[coachTeam]?.grad) ?? classes(store)[0];
/** Plans used to hold every class together, under the gender alone. */
export const planOf = (store, gender = genderOf(), grad = classOf(store)) =>
  cleanPlan(store, gender, grad, plans[coachTeam]?.[gender + grad] ?? plans[coachTeam]?.[gender]);
export const available = (store, gender, grad, plan) =>
  store.swimmers.filter((s) => s.g === gender && s.grad === grad && canRecruit(store, s) && !plan.recruits.includes(s.id));

/** Scoring the meet without recruits is the same work after every change, so it is kept. */
function baseline(store, gender, grad, { meet, everyone }) {
  const key = `roster ${coachTeam} ${gender} ${grad} ${meet} ${everyone}`;
  if (!store.cache.has(key)) {
    const scenario = makeScenario(store, { team: coachTeam, gender, meet, gone: everyone ? [] : goneBy(store, grad) });
    const lineup = automaticLineup(scenario);
    store.cache.set(key, { key, scenario, lineup, score: scoreMeet(scenario, lineup) });
  }
  return store.cache.get(key);
}

const activePins = ({ pins, recruits }) => Object.fromEntries(recruits.filter((id) => pins[id]).map((id) => [id, pins[id]]));

let last = {};
/** Everything the page shows. One change reads it several times, so the last answer is kept. */
export function readPlan(store) {
  const gender = genderOf();
  const grad = classOf(store);
  const plan = planOf(store, gender, grad);
  const key = JSON.stringify([coachTeam, gender, grad, plan]);
  if (last.store !== store || last.key !== key) last = { store, key, now: scorePlan(store, gender, grad, plan) };
  return last.now;
}

function scorePlan(store, gender, grad, plan) {
  const before = baseline(store, gender, grad, plan);
  const scenario = withRecruits(before.scenario, store, plan.recruits);
  const lineup = plan.manual ? cleanLineup(scenario, plan.lineup) : automaticLineup(scenario, activePins(plan));
  return {
    team: store.college.teamById.get(coachTeam), gender, grad, gone: goneBy(store, grad), plan, meets: meetsFor(store, coachTeam),
    meet: store.college.meetById.get(plan.meet), before, scenario, lineup, after: scoreMeet(scenario, lineup),
  };
}

/** The recruits who would add most to this meet, each on their own. */
export function bestRecruits(store, { gender, grad, plan, before }, n) {
  const key = `${before.key} recruits`;
  if (!store.cache.has(key)) {
    const everyone = available(store, gender, grad, { recruits: [] }).map((s) => s.id);
    const { squad } = withRecruits({ ...before.scenario, squad: [] }, store, everyone);
    store.cache.set(key, suggestions(before.scenario, before.lineup, squad, LIMIT + n));
  }
  return store.cache.get(key).filter((s) => !plan.recruits.includes(s.recruit.id)).slice(0, n);
}

export const eventsOf = (lineup, id) => Object.keys(lineup.events).filter((e) => lineup.events[e].includes(id));

/** What a recruit's next event has to fit around. The automatic lineup moves everyone who was not placed by hand. */
export function fixedEntries({ plan, scenario, lineup }, id) {
  if (plan.manual) return lineup;
  const pins = { ...plan.pins, [id]: eventsOf(lineup, id) };
  const events = scenario.events.map((event) => [event, plan.recruits.filter((r) => pins[r]?.includes(event))]);
  return cleanLineup(scenario, { events: Object.fromEntries(events) });
}

// ---------- changing the plan ----------

const toggled = (list, item) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

function toggleEntry(now, event, id) {
  const { events } = now.lineup;
  return { lineup: { ...now.lineup, events: { ...events, [event]: toggled(events[event], id) } } };
}

/** Each takes what is on the page and what was chosen, and returns the parts of the plan that change. */
const CHANGES = {
  meet: (now, { value }) => ({ meet: Number(value) }),
  everyone: ({ plan }) => ({ everyone: !plan.everyone }),
  add: ({ plan }, { id }) => ({ recruits: [...plan.recruits, id] }),
  remove: ({ plan }, { id }) => ({ recruits: plan.recruits.filter((x) => x !== id) }),
  // Ticking an event says exactly which events this recruit swims; until then the lineup decides.
  pin: (now, { id, event }) => (now.plan.manual ? toggleEntry(now, event, id)
    : { pins: { ...now.plan.pins, [id]: toggled(eventsOf(now.lineup, id), event) } }),
  unpin: ({ plan }, { id }) => ({ pins: { ...plan.pins, [id]: undefined } }),
  automatic: () => ({ manual: false }),
  // Manual work waits here while the lineup is automatic.
  manual: ({ plan, lineup }) => ({ manual: true, lineup: plan.lineup ?? lineup }),
  restart: ({ plan, scenario }) => ({ lineup: automaticLineup(scenario, activePins(plan)) }),
  entry: (now, { event, id }) => toggleEntry(now, event, id),
  leg: ({ lineup }, { event, leg, value }) => ({
    lineup: { ...lineup, relays: { ...lineup.relays, [event]: lineup.relays[event].with(leg, Number(value) || null) } },
  }),
};

export function changePlan(store, name, choice) {
  const now = readPlan(store);
  const changes = CHANGES[name](now, choice);
  if (name === 'add') setStar(choice.id, true);
  if (changes.lineup) changes.madeFor = now.plan.lineup && name === 'manual' ? now.plan.madeFor : now.plan.meet;
  savePlan(coachTeam, now.gender, now.grad, { ...now.plan, ...changes });
}
export const choose = (store, { gender = genderOf(), grad = classOf(store) }) => savePlan(coachTeam, gender, grad, planOf(store, gender, grad));

// ---------- the potential recruits, from any page ----------

/** Everyone starred of this gender, and class if one is given, in the order they were added. A plan switches some of them on. */
export const starred = (store, gender, grad) => [...shortlist].map((id) => store.swimmerById.get(id)).filter((s) => s?.g === gender && (!grad || s.grad === grad));

export function toggleStar(id) {
  const on = !shortlist.has(id);
  setStar(id, on);
  if (!on) forgetRecruit(id);
}

/** Plans saved before the star filled these lists can hold swimmers who were never starred. */
export function starPlanned(store) {
  for (const { id: team } of store.college.teams) {
    for (const plan of Object.values(plans[team] ?? {})) {
      for (const id of Array.isArray(plan?.recruits) ? plan.recruits : []) if (store.swimmerById.has(id)) setStar(id, true, team);
    }
  }
}
