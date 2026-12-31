// Signing in, in a real browser. The test plays the accounts server; tests/accounts.js checks the real one.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { server } from '../../scripts/serve.js';

const COACH = { id: 'a', email: 'dana@school.edu', name: 'Dana Reyes', team: 1 };
const PASSWORD = 'lane four at dawn';
const CODE = 'ab12'.repeat(16);

let browser;
let site;
before(async () => {
  await new Promise((ready) => { server.listen(0, '127.0.0.1', ready); });
  site = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server.close();
  server.closeAllConnections();
});

/** A server with one account. `down` is true while it cannot be reached. */
function accountServer() {
  const state = { signedIn: false, down: false, recruits: new Set(), plans: {}, joins: 0 };
  const account = () => ({ account: state.signedIn ? { coach: COACH, recruits: [...state.recruits], plans: state.plans } : null });
  const enter = (fine) => { state.signedIn = fine; return fine ? [200, account()] : [401, { error: 'That email and password do not match an account.' }]; };
  const answers = {
    'GET session': () => [200, account()],
    'POST session': ({ password }) => enter(password === PASSWORD),
    'DELETE session': () => { state.signedIn = false; return [200, account()]; },
    'POST join': ({ code, password }) => {
      assert.equal(code, CODE);
      if (password === undefined) return [200, { invited: COACH }];
      state.joins += 1;
      return enter(true);
    },
    'PATCH saved': ({ recruits, plans }) => {
      if (!state.signedIn) return [401, { error: 'You are signed out.' }];
      for (const [id, on] of Object.entries(recruits)) if (on) state.recruits.add(Number(id)); else state.recruits.delete(Number(id));
      Object.assign(state.plans, plans);
      return [200, { saved: true }];
    },
  };
  state.play = (context) => context.route(/\/api\/(session|join|saved)$/, (route) => {
    if (state.down) return route.abort();
    const request = route.request();
    const [status, body] = answers[`${request.method()} ${request.url().split('/').at(-1)}`](request.postDataJSON());
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return state;
}

/** Opens the site against `state`. Any script error along the way fails the test. */
async function visit(state, hash, work) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  try {
    await context.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ body: '', contentType: 'text/css' }));
    await state.play(context);
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (error) => problems.push(error.message));
    await page.goto(`${site}/${hash}`);
    await work(page, context);
    assert.deepEqual(problems, []);
  } finally { await context.close(); }
}
const signIn = async (page, password = PASSWORD) => {
  await page.locator('#email').fill(COACH.email);
  await page.locator('#password').fill(password);
  await page.locator('#sign-in .button').click();
};
const roster = (page) => page.getByRole('heading', { name: 'Roster builder' }).waitFor();
const star = (page) => page.locator('[data-star][aria-pressed=false]').first().click();
const until = async (check) => { for (let i = 0; i < 100 && !check(); i++) await new Promise((done) => { setTimeout(done, 50); }); assert.ok(check()); };

test('an invitation leaves the address bar at once, and opens the coach’s own team', () => {
  const state = accountServer();
  return visit(state, `#join-${CODE}`, async (page) => {
    await page.getByRole('heading', { name: 'Welcome, Dana Reyes' }).waitFor();
    assert.equal(new URL(page.url()).hash, '#join');
    assert.equal((await page.evaluate(() => JSON.stringify(localStorage))).includes(CODE), false);
    await page.locator('#password').fill('short');
    assert.equal(await page.locator('#password-hint').innerText(), '7 more characters needed.');
    await page.locator('#password').fill(PASSWORD);
    await page.locator('#join .button').dblclick();
    await roster(page);
    assert.equal(state.joins, 1);
    assert.equal(await page.locator('#coach-link').innerText(), 'Dana Reyes');
    assert.match(await page.locator('.title').innerText(), /Hallam Valley University/);
  });
});

test('a wrong password says so and keeps the email, and stars from before signing in go along', () => {
  const state = accountServer();
  return visit(state, '', async (page) => {
    await star(page);
    await page.locator('#coach-link', { hasText: 'Sign in' }).click();
    await signIn(page, 'wrong');
    await page.locator('#account-problem', { hasText: 'do not match' }).waitFor();
    assert.equal(await page.locator('#email').inputValue(), COACH.email);
    await signIn(page);
    await roster(page);
    await until(() => state.recruits.size === 1);
  });
});

test('work done with no connection, or after the session ended, reaches the account later', () => {
  const state = accountServer();
  return visit(state, '#coach', async (page) => {
    await signIn(page);
    await roster(page);
    await page.locator('.brand').click();
    state.down = true;
    await star(page);
    await page.locator('#unsaved', { hasText: '1 change kept in this browser' }).waitFor();
    await page.reload();
    await page.locator('#unsaved', { hasText: '1 change kept in this browser' }).waitFor();
    state.down = false;
    await page.reload();
    await until(() => state.recruits.size === 1);

    state.signedIn = false;
    await star(page);
    await page.locator('#unsaved', { hasText: 'You were signed out' }).waitFor();
    assert.equal(state.recruits.size, 1);
    await page.locator('#unsaved a').click();
    await signIn(page);
    await until(() => state.recruits.size === 2);
    await page.locator('#unsaved').waitFor({ state: 'hidden' });
  });
});

test('signing out ends every tab and leaves nothing of the account behind', () => {
  const state = accountServer();
  return visit(state, '#coach', async (page, context) => {
    await signIn(page);
    await roster(page);
    const other = await context.newPage();
    await other.goto(`${site}/#shortlist`);
    await other.locator('#coach-link', { hasText: 'Dana Reyes' }).click();
    await other.getByRole('button', { name: 'Sign out' }).click();
    for (const tab of [other, page]) await tab.locator('#coach-link', { hasText: 'Sign in' }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('touchpad-account')), null);
  });
});

test('without a database there is no sign-in, only the sample coaches', async () => {
  const state = { play: (context) => context.route('**/api/session', (route) => route.fulfill({ status: 501, contentType: 'application/json', body: '{"error":"none"}' })) };
  await visit(state, '#coach', async (page) => {
    await page.getByRole('heading', { name: 'Pick a coach' }).waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#sign-in').count(), 0);
  });
});
