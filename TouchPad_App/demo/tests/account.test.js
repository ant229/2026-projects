// The page's side of accounts: what it keeps, sends and sends again. The server's side is in tests/accounts.js.

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map();
globalThis.localStorage = {
  getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: (key) => stored.delete(key),
};
const saved = await import('../app/saved.js');
const { access, sendChanges, signOut } = await import('../app/account.js');

const COACH = { id: 'a', email: 'a@school.edu', name: 'Dana Reyes', team: 3 };
const realFetch = globalThis.fetch;
let sent;
/** Answers each request in turn, repeating the last answer. */
function serve(...answers) {
  sent = [];
  globalThis.fetch = async (path, { body }) => {
    sent.push(body && JSON.parse(body));
    const answer = answers[Math.min(sent.length, answers.length) - 1];
    if (answer === 'offline') throw new TypeError('Failed to fetch');
    return typeof answer === 'string' ? new Response(answer, { headers: { 'content-type': 'text/html' } }) : Response.json({ error: 'No.' }, { status: answer });
  };
}
beforeEach(() => {
  Object.assign(access, { signedOut: false, trouble: '' });
  saved.openAccount({ coach: COACH, recruits: [1, 2], plans: {} });
});
afterEach(() => {
  saved.closeAccount();
  stored.clear();
  globalThis.fetch = realFetch;
});

test('sends only what changed, then has nothing left to send', async () => {
  serve(200);
  saved.setStar(5, true);
  saved.setStar(1, false);
  saved.savePlan(3, 'F', 2027, { recruits: [5] });
  assert.equal(await sendChanges(), true);
  assert.deepEqual(sent, [{ coach: 'a', recruits: { 1: false, 5: true }, plans: { F2027: { recruits: [5] } } }]);
  assert.deepEqual([...saved.shortlist], [2, 5]);
});

test('a change that did not arrive survives a reload, on top of what the server has', async () => {
  for (const failure of ['offline', '<html>Welcome, guest</html>', 503]) {
    serve(failure);
    saved.setStar(5, true);
    assert.equal(await sendChanges(), false);
    assert.ok(access.trouble);
    saved.openAccount({ coach: COACH, recruits: [1, 9], plans: {} });
    assert.deepEqual([...saved.shortlist], [1, 9, 5], String(failure));
  }
});

test('a newer change made while an older one is on its way is not forgotten', async () => {
  serve(200);
  saved.setStar(5, true);
  const sending = sendChanges();
  await null;
  saved.setStar(5, false);
  await sending;
  await sendChanges();
  assert.equal(sent.at(-1).recruits[5], false);
  assert.equal(saved.countUnsent(), 0);
});

test('an ended session keeps the work and waits for the coach', async () => {
  serve(401);
  saved.setStar(5, true);
  await sendChanges();
  assert.equal(access.signedOut, true);
  await sendChanges();
  assert.equal(sent.length, 1);
  assert.equal(saved.countUnsent(), 1);
});

test('another coach on the same browser never gets the last one’s unsent changes', () => {
  saved.setStar(5, true);
  saved.openAccount({ coach: { ...COACH, id: 'b', team: 4 }, recruits: [], plans: {} });
  assert.deepEqual([[...saved.shortlist], saved.countUnsent(), saved.coachTeam], [[], 0, 4]);
});

test('signing out leaves the demo as it was and nothing of the account', async () => {
  saved.closeAccount();
  saved.saveCoach(7);
  saved.setStar(8, true);
  saved.openAccount({ coach: COACH, recruits: [1], plans: {} });
  saved.setStar(2, true);
  serve(200);
  await signOut();
  assert.deepEqual([saved.coachTeam, [...saved.shortlist], saved.keptAccount()], [7, [8], null]);
});
