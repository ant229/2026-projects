// The signed-in coach: asking the server who that is, and sending each change to their account.

import { ReaderProblem as Problem } from './claude.js';
import { account, closeAccount, countUnsent, keptAccount, listenForUnsent, markSent, openAccount, takeLooseStars } from './saved.js';

const PAUSE = 600; // a coach often makes several changes in a row
const RETRIES = [2000, 5000, 15000, 30000, 60000];

/** `available`: this site has accounts. `signedOut`: the server ended the session while the coach was working.
    `trouble`: why the last change is not saved. `invitation`: what the page at #join shows. */
export const access = { available: false, signedOut: false, trouble: '', invitation: { state: 'missing' } };

let changed = () => {};
export const watchAccount = (listener) => { changed = listener; };

export async function ask(method, path, body, { timeout = 15000 } = {}) {
  const text = body && JSON.stringify(body);
  let response;
  let answer;
  try {
    response = await fetch(path, {
      method, body: text, headers: body && { 'content-type': 'application/json' }, signal: AbortSignal.timeout(timeout),
      keepalive: Boolean(text) && text.length < 60_000, // so a change sent while the page closes still arrives; browsers refuse more
    });
    // Hotel and campus Wi-Fi can answer any address with their own sign-in page.
    if (response.ok && !response.headers.get('content-type')?.includes('json')) throw new Problem('This Wi-Fi may need you to sign in to it.');
    answer = response.headers.get('content-type')?.includes('json') ? await response.json() : {};
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem('Touchpad can’t be reached. Check your connection.');
  }
  if (response.ok) return answer;
  throw Object.assign(new Problem(answer.error ?? `The server answered with error ${response.status}.`), { status: response.status });
}

/** The server's answer after signing in or setting a password. */
export function enter(store, saved) {
  if (!store.college.teamById.has(saved.coach.team)) throw new Problem('Your team is not in this version of the sample data. Ask the person who invited you.');
  openAccount(saved);
  Object.assign(access, { available: true, signedOut: false, trouble: '' });
}
export function signedIn(store, saved) {
  enter(store, saved);
  takeLooseStars();
  queue();
}

let found = Promise.resolve();
/** Show this browser's copy at once, then the account as the server has it. */
export function findAccount(store, show) {
  if (globalThis.claude?.use) return; // a Claude artifact has no server
  const kept = keptAccount();
  if (kept && store.college.teamById.has(kept.coach.team)) {
    openAccount(kept);
    show();
  }
  found = look(store).then(() => {
    show();
    queue();
    if (access.trouble) setTimeout(findAccount, 30_000, store, show);
  });
}
async function look(store) {
  try {
    const { account: saved } = await ask('GET', 'api/session');
    Object.assign(access, { available: true, trouble: '' });
    if (saved) enter(store, saved);
    else if (countUnsent()) access.signedOut = true; // keep the work on the page until they sign in again
    else if (account) closeAccount();
  } catch (error) {
    // 501 is a site with no database, and 404 one with no server at all.
    access.available = ![404, 405, 501].includes(error.status);
    if (account) access.trouble = error.message;
    if (!(error instanceof Problem)) throw error;
  }
}

let timer;
let sending = false;
let failures = 0;
function queue(wait = PAUSE) {
  clearTimeout(timer);
  timer = setTimeout(sendChanges, wait);
}

/** Send what the server has not confirmed. Sending something twice does no harm. Gives true once nothing is left. */
export async function sendChanges() {
  clearTimeout(timer);
  await found; // or an older answer about the account could land on top of a newer change
  if (sending || access.signedOut || !countUnsent()) return !countUnsent();
  sending = true;
  const { coach, unsent } = account;
  const sent = { recruits: { ...unsent.recruits }, plans: { ...unsent.plans } };
  let again = true;
  try {
    await ask('PATCH', 'api/saved', { coach: coach.id, ...sent });
    if (account?.coach.id === coach.id) markSent(sent);
    access.trouble = '';
    failures = 0;
  } catch (error) {
    access.signedOut = error.status === 401;
    access.trouble = error.message;
    again = !(error.status >= 400 && error.status < 500); // the same change would be refused again
  } finally {
    sending = false;
  }
  changed();
  if (again && countUnsent()) queue(access.trouble ? RETRIES[Math.min(failures++, RETRIES.length - 1)] : PAUSE);
  return !countUnsent();
}

export async function signOut() {
  await ask('DELETE', 'api/session');
  closeAccount();
  Object.assign(access, { signedOut: false, trouble: '' });
}

listenForUnsent(() => queue());
globalThis.addEventListener?.('online', () => queue(0));
globalThis.document?.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') sendChanges(); });
