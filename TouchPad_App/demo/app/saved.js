// The potential recruits (starred swimmers), recent questions, coach and What if plans, kept in this browser only.

function load(key, empty) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value?.constructor === empty.constructor ? value : empty;
  } catch { return empty; } // blocked storage or a damaged entry: start empty
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private browsing: keep it for this visit */ }
}

export const shortlist = new Set(load('touchpad-shortlist', []));
export function setStar(id, on) {
  if (on) shortlist.add(id); else shortlist.delete(id);
  save('touchpad-shortlist', [...shortlist]);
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
export function saveCoach(teamId) {
  coachTeam = teamId;
  save('touchpad-coach', teamId);
}

/** What if plans as they were saved: { teamId: { gender, F: plan, M: plan } }. Check them before use. */
export const plans = load('touchpad-plans', {});
/** Another tab saved something, so this tab must not write over it with an older copy. */
export function rereadSaved() {
  Object.assign(plans, load('touchpad-plans', {}));
  shortlist.clear();
  for (const id of load('touchpad-shortlist', [])) shortlist.add(id);
}
export function savePlan(teamId, gender, plan) {
  plans[teamId] = { ...plans[teamId], gender, [gender]: plan };
  save('touchpad-plans', plans);
}
/** Take a swimmer out of every coach's plan. Saved plans can be damaged, so look before changing one. */
export function forgetRecruit(id) {
  for (const team of Object.values(plans)) {
    for (const gender of ['F', 'M']) {
      const plan = team?.[gender];
      if (Array.isArray(plan?.recruits)) team[gender] = { ...plan, recruits: plan.recruits.filter((x) => x !== id), pins: { ...plan.pins, [id]: undefined } };
    }
  }
  save('touchpad-plans', plans);
}
