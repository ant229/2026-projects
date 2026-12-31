// The potential recruits (starred swimmers), recent questions, coach and Roster builder plans. The demo keeps them in this
// browser only. For a signed-in coach this is a working copy, and app/account.js sends each change to their account.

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

/** The team of the signed-in coach, or of the coach picked from the demo menu, or 0. */
export let coachTeam = load('touchpad-coach', 0);

/** Potential recruits, by team: every coach has a list of their own, and 0 is the list before a coach is picked. */
let lists = load('touchpad-lists', {});
// Until December 2026 one list was shared by everyone.
if (!Object.keys(lists).length) lists[coachTeam] = load('touchpad-shortlist', []);
/** Plans as they were saved: { teamId: { gender, grad, F2027: plan, M2027: plan, ... } }. Check them before use. */
export let plans = load('touchpad-plans', {});

const listOf = (team) => new Set(Array.isArray(lists[team]) ? lists[team] : []);
/** The current coach's potential recruits. */
export let shortlist = listOf(coachTeam);

// ---------- a signed-in coach ----------

// While someone is signed in, `lists` and `plans` hold only their account. The demo's own stay stored, untouched.
const ACCOUNT = 'touchpad-account';
/** { coach, unsent } while signed in, or null. `unsent` is what the server has not confirmed yet. */
export let account = null;
let onUnsent = () => {};
export const listenForUnsent = (listener) => { onUnsent = listener; };

const nothing = () => ({ recruits: {}, plans: {} });
export const countUnsent = () => (account ? Object.keys(account.unsent.recruits).length + Object.keys(account.unsent.plans).length : 0);
const keepAccount = () => save(ACCOUNT, { ...account, recruits: lists[coachTeam], plans: plans[coachTeam] });

/** This browser's copy of the last account signed in here, for when the server cannot be asked. */
export function keptAccount() {
  const kept = load(ACCOUNT, {});
  return Number.isInteger(kept.coach?.team) && kept.unsent?.recruits && kept.unsent?.plans ? kept : null;
}

/** Puts what this tab has not sent yet on top of what was saved. */
function showSaved(recruits, saved) {
  const list = new Set(recruits);
  for (const [id, on] of Object.entries(account.unsent.recruits)) if (on) list.add(Number(id)); else list.delete(Number(id));
  lists = { [coachTeam]: [...list] };
  plans = { [coachTeam]: { ...saved, ...account.unsent.plans } };
  shortlist = listOf(coachTeam);
}

export function openAccount({ coach, recruits, plans: saved }) {
  const kept = keptAccount();
  const same = kept?.coach.id === coach.id;
  account = { coach, unsent: account?.coach.id === coach.id ? account.unsent : same ? kept.unsent : nothing() };
  coachTeam = coach.team;
  // Which team and class were open last belongs to this browser, not to the account.
  showSaved(recruits, { ...(same && { gender: kept.plans?.gender, grad: kept.plans?.grad }), ...saved });
  keepAccount();
}

/** Swimmers starred before signing in go with the coach who signs in, as they do with a coach picked from the menu. */
export function takeLooseStars() {
  const all = load('touchpad-lists', {});
  for (const id of Array.isArray(all[0]) ? all[0] : []) setStar(id, true);
  save('touchpad-lists', { ...all, 0: [] });
}

export function closeAccount() {
  account = null;
  try { localStorage.removeItem(ACCOUNT); } catch { /* blocked storage never held it */ }
  coachTeam = load('touchpad-coach', 0);
  rereadSaved();
}

function send(change) {
  for (const kind of ['recruits', 'plans']) Object.assign(account.unsent[kind], change[kind]);
  keepAccount();
  onUnsent();
}
/** Forget what the server has confirmed, but not a newer change to the same thing. */
export function markSent(sent) {
  for (const kind of ['recruits', 'plans']) {
    for (const [name, value] of Object.entries(sent[kind])) if (account.unsent[kind][name] === value) delete account.unsent[kind][name];
  }
  keepAccount();
}

// ---------- changes ----------

export function setStar(id, on, team = coachTeam) {
  const list = listOf(team);
  if (on) list.add(id); else list.delete(id);
  lists[team] = [...list];
  if (team === coachTeam) shortlist = list;
  if (account) send({ recruits: { [id]: on } }); else save('touchpad-lists', lists);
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

/** Another tab saved something, so this tab must not write over it with an older copy. */
export function rereadSaved() {
  if (account) {
    const kept = keptAccount();
    if (kept) showSaved(kept.recruits, kept.plans); // without saving, or two tabs would answer each other forever
    return;
  }
  lists = load('touchpad-lists', {});
  plans = load('touchpad-plans', {});
  shortlist = listOf(coachTeam);
}
export function savePlan(teamId, gender, grad, plan) {
  plans[teamId] = { ...plans[teamId], gender, grad, [gender + grad]: plan };
  if (account) send({ plans: { [gender + grad]: plan } }); else save('touchpad-plans', plans);
}
/** Take a swimmer out of this coach's plans. Saved plans can be damaged, so look before changing one. */
export function forgetRecruit(id) {
  const team = plans[coachTeam];
  const changed = {};
  for (const [name, plan] of Object.entries(team ?? {})) {
    if (!Array.isArray(plan?.recruits)) continue;
    const without = { ...plan, recruits: plan.recruits.filter((x) => x !== id), pins: { ...plan.pins, [id]: undefined } };
    if (plan.recruits.includes(id) || plan.pins?.[id]) changed[name] = without;
  }
  Object.assign(team ?? {}, changed);
  if (account) send({ plans: changed }); else save('touchpad-plans', plans);
}
