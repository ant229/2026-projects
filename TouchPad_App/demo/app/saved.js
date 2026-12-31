// The potential recruits (starred swimmers), recent questions, coach and Roster builder plans, kept in this browser only.

function load(key, empty) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value?.constructor === empty.constructor ? value : empty;
  } catch { return empty; } // blocked storage or a damaged entry: start empty
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private browsing: keep it for this visit */ }
}

export const recent = load('touchpad-recent', []).filter((q) => typeof q === 'string');
export function remember(question) {
  const at = recent.indexOf(question);
  if (at >= 0) recent.splice(at, 1);
  recent.unshift(question);
  recent.length = Math.min(recent.length, 4);
  save('touchpad-recent', recent);
}

/** The team whose coach was picked from the demo menu, or 0. */
export let coachTeam = load('touchpad-coach', 0);

/** Starred swimmers, by team: every coach has a list of their own, and 0 is the list before a coach is picked. */
const lists = load('touchpad-lists', {});
// Until December 2026 one list was shared by everyone.
if (!Object.keys(lists).length) lists[coachTeam] = load('touchpad-shortlist', []);
const listOf = (team) => new Set(Array.isArray(lists[team]) ? lists[team] : []);

/** The current coach's potential recruits. */
export let shortlist = listOf(coachTeam);
export function setStar(id, on, team = coachTeam) {
  const list = listOf(team);
  if (on) list.add(id); else list.delete(id);
  lists[team] = [...list];
  save('touchpad-lists', lists);
  if (team === coachTeam) shortlist = list;
}
export function saveCoach(teamId) {
  // Swimmers starred before picking a coach go with that coach.
  if (!coachTeam && teamId) {
    lists[teamId] = [...new Set([...listOf(teamId), ...listOf(0)])];
    lists[0] = [];
    save('touchpad-lists', lists);
  }
  coachTeam = teamId;
  shortlist = listOf(teamId);
  save('touchpad-coach', teamId);
}

/** Plans as they were saved: { teamId: { gender, grad, F2027: plan, M2027: plan, ... } }. Check them before use. */
export const plans = load('touchpad-plans', {});
/** Another tab saved something, so this tab must not write over it with an older copy. */
export function rereadSaved() {
  Object.assign(plans, load('touchpad-plans', {}));
  Object.assign(lists, load('touchpad-lists', {}));
  shortlist = listOf(coachTeam);
}
export function savePlan(teamId, gender, grad, plan) {
  plans[teamId] = { ...plans[teamId], gender, grad, [gender + grad]: plan };
  save('touchpad-plans', plans);
}
/** Take a swimmer out of this coach's plans. Saved plans can be damaged, so look before changing one. */
export function forgetRecruit(id) {
  const team = plans[coachTeam];
  for (const [name, plan] of Object.entries(team ?? {})) {
    if (Array.isArray(plan?.recruits)) team[name] = { ...plan, recruits: plan.recruits.filter((x) => x !== id), pins: { ...plan.pins, [id]: undefined } };
  }
  save('touchpad-plans', plans);
}
