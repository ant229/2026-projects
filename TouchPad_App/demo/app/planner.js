// The coach's What if plan: checking what was saved, scoring it, and changing it.

import { useTeam } from './data.js';
import { coachTeam, plans, saveCoach, savePlan } from './saved.js';
import {
  automaticLineup, cleanLineup, makeScenario, meetsFor, scoreMeet, suggestions, withRecruits,
} from './whatif.js';

export const LIMIT = 8;

// ---------- the coach ----------

/** Point every comparison in the app at this coach's team, or at the sample team when there is no coach. */
export function followCoach(store, teamId = coachTeam) {
  const known = store.college.teamById.has(teamId) ? teamId : 0;
  if (known !== coachTeam) saveCoach(known);
  useTeam(store, known || store.college.teams[0].id);
}

/** Recruits who have promised to swim elsewhere are not worth planning around. */
export const canRecruit = (store, s) => !s.commit || s.commit === store.college.teamById.get(coachTeam).name;

// ---------- the plan ----------

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const lists = (value) => Object.fromEntries(Object.entries(isObject(value) ? value : {}).filter(([, list]) => Array.isArray(list)));

/** Saved plans can be old, damaged or edited by hand, so nothing in them is trusted. */
export function cleanPlan(store, gender, saved) {
  const raw = isObject(saved) ? saved : {};
  const meets = meetsFor(store, coachTeam);
  const meet = meets.find((m) => m.id === raw.meet) ?? meets[0];
  const fits = (s) => s?.g === gender && canRecruit(store, s);
  const recruits = [...new Set(Array.isArray(raw.recruits) ? raw.recruits : [])]
    .filter((id) => fits(store.swimmerById.get(id))).slice(0, LIMIT);
  const pins = Object.fromEntries(Object.entries(lists(raw.pins)).filter(([id]) => recruits.includes(Number(id)))
    .map(([id, events]) => [id, [...new Set(events)].filter((e) => store.lines.get(Number(id))?.has(e)).slice(0, meet.rules.individual)]));
  const lineup = isObject(raw.lineup) ? { events: lists(raw.lineup.events), relays: lists(raw.lineup.relays) } : null;
  return { meet: meet.id, seniors: raw.seniors === true, recruits, pins, manual: raw.manual === true && lineup !== null, lineup, madeFor: raw.madeFor };
}

export const genderOf = () => (plans[coachTeam]?.gender === 'M' ? 'M' : 'F');
export const planOf = (store, gender = genderOf()) => cleanPlan(store, gender, plans[coachTeam]?.[gender]);
export const available = (store, gender, plan) =>
  store.swimmers.filter((s) => s.g === gender && canRecruit(store, s) && !plan.recruits.includes(s.id));

/** Scoring the meet without recruits is the same work after every change, so it is kept. */
function baseline(store, gender, { meet, seniors }) {
  const key = `what if ${coachTeam} ${gender} ${meet} ${seniors}`;
  if (!store.cache.has(key)) {
    const scenario = makeScenario(store, { team: coachTeam, gender, meet, seniors });
    const lineup = automaticLineup(scenario);
    store.cache.set(key, { key, scenario, lineup, score: scoreMeet(scenario, lineup) });
  }
  return store.cache.get(key);
}

let last = {};
/** Everything the page shows. One change reads it several times, so the last answer is kept. */
export function readPlan(store) {
  const gender = genderOf();
  const plan = planOf(store, gender);
  const key = JSON.stringify([coachTeam, gender, plan]);
  if (last.store !== store || last.key !== key) last = { store, key, now: scorePlan(store, gender, plan) };
  return last.now;
}

function scorePlan(store, gender, plan) {
  const before = baseline(store, gender, plan);
  const scenario = withRecruits(before.scenario, store, plan.recruits);
  const lineup = plan.manual ? cleanLineup(scenario, plan.lineup) : automaticLineup(scenario, plan.pins);
  return {
    team: store.college.teamById.get(coachTeam), gender, plan, meets: meetsFor(store, coachTeam),
    meet: store.college.meetById.get(plan.meet), before, scenario, lineup, after: scoreMeet(scenario, lineup),
  };
}

/** The recruits who would add most to this meet, each on their own. */
export function bestRecruits(store, { gender, plan, before }, n) {
  const key = `${before.key} recruits`;
  if (!store.cache.has(key)) {
    const everyone = available(store, gender, { recruits: [] }).map((s) => s.id);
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
  seniors: ({ plan }) => ({ seniors: !plan.seniors }),
  add: ({ plan }, { id }) => ({ recruits: [...plan.recruits, id] }),
  remove: ({ plan }, { id }) => ({ recruits: plan.recruits.filter((x) => x !== id) }),
  // Ticking an event says exactly which events this recruit swims; until then the lineup decides.
  pin: (now, { id, event }) => (now.plan.manual ? toggleEntry(now, event, id)
    : { pins: { ...now.plan.pins, [id]: toggled(eventsOf(now.lineup, id), event) } }),
  unpin: ({ plan }, { id }) => ({ pins: { ...plan.pins, [id]: undefined } }),
  automatic: () => ({ manual: false }),
  // Manual work waits here while the lineup is automatic.
  manual: ({ plan, lineup }) => ({ manual: true, lineup: plan.lineup ?? lineup }),
  restart: ({ plan, scenario }) => ({ lineup: automaticLineup(scenario, plan.pins) }),
  entry: (now, { event, id }) => toggleEntry(now, event, id),
  leg: ({ lineup }, { event, leg, value }) => ({
    lineup: { ...lineup, relays: { ...lineup.relays, [event]: lineup.relays[event].with(leg, Number(value) || null) } },
  }),
};

export function changePlan(store, name, choice) {
  const now = readPlan(store);
  const changes = CHANGES[name](now, choice);
  if (changes.lineup) changes.madeFor = now.plan.lineup && name === 'manual' ? now.plan.madeFor : now.plan.meet;
  savePlan(coachTeam, now.gender, { ...now.plan, ...changes });
}
export const chooseGender = (store, gender) => savePlan(coachTeam, gender, planOf(store, gender));

// ---------- the potential roster, from any page ----------

export const onRoster = (store, s) => planOf(store, s.g).recruits.includes(s.id);
export const isFull = (store, s) => planOf(store, s.g).recruits.length >= LIMIT;
export const rosterSize = (store) => ['F', 'M'].reduce((sum, g) => sum + planOf(store, g).recruits.length, 0);

/** Put a swimmer on the plan for their gender, or take them off. */
export function toggleRoster(store, id) {
  const swimmer = store.swimmerById.get(id);
  if (!onRoster(store, swimmer) && isFull(store, swimmer)) return;
  chooseGender(store, swimmer.g);
  changePlan(store, onRoster(store, swimmer) ? 'remove' : 'add', { id });
}
