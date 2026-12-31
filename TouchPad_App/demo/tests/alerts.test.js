// Alert emails: who gets told, how often, and what is left out.

import { after, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as problem from '../api/problem.js';
import * as read from '../api/read.js';
import * as status from '../api/status.js';
import { report } from '../server/alerts.js';
import { limitReached, PER_DAY } from '../server/limits.js';

const saved = { ...process.env };
const realFetch = globalThis.fetch;
let emails;
let answer; // what the email service says back

beforeEach(() => {
  mock.method(console, 'error', () => {});
  Object.assign(process.env, { RESEND_API_KEY: 'not-a-real-key', ALERT_EMAIL: 'owner@example.com' });
  for (const name of ['POSTGRES_URL', 'ANTHROPIC_API_KEY']) delete process.env[name];
  emails = [];
  answer = async () => new Response('{}');
  globalThis.fetch = async (url, { headers, body }) => {
    assert.equal(url, 'https://api.resend.com/emails');
    emails.push({ key: headers['idempotency-key'], ...JSON.parse(body) });
    return answer();
  };
});
after(() => { process.env = saved; globalThis.fetch = realFetch; });

const send = (body, headers = { 'content-type': 'application/json', 'user-agent': 'Test browser' }) =>
  problem.POST(new Request('http://site/api/problem', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }));

test('the same problem is emailed once an hour, and a different one straight away', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  await Promise.all([1, 2, 3].map(() => report('A broke', new Error('why'))));
  await report('B broke', 'reason');
  assert.deepEqual(emails.map((e) => e.subject), ['Touchpad: A broke', 'Touchpad: B broke']);
  assert.match(emails[0].text, /Error: why/);
  assert.equal(emails[0].to, 'owner@example.com');
  t.mock.timers.tick(3_600_000);
  await report('A broke', new Error('why'));
  assert.equal(emails.length, 3);
  assert.notEqual(emails[0].key, emails[2].key);
});

test('a failed email never breaks the page, and the next problem tries again', async () => {
  for (const failure of [async () => new Response('no', { status: 500 }), async () => { throw new TypeError('fetch failed'); }]) {
    answer = failure;
    await report('C broke', 'reason');
  }
  assert.equal(emails.length, 2);
  answer = async () => new Response('another server already sent it', { status: 409 });
  await report('C broke', 'reason');
  await report('C broke', 'reason');
  assert.equal(emails.length, 3);
});

test('without an address or a key, nothing is sent and the status page says so', async () => {
  assert.match((await (await status.GET()).json()).alerts, /emailed/);
  delete process.env.ALERT_EMAIL;
  await report('D broke', 'reason');
  assert.equal(emails.length, 0);
  assert.match((await (await status.GET()).json()).alerts, /only logged/);
});

test('reports from browsers share one email an hour, however many arrive', async () => {
  const replies = await Promise.all(['one', 'two', 'three'].map((message) => send({ message, stack: 's'.repeat(5000), page: '#browse', question: 'private words' })));
  assert.ok(replies.every((r) => r.status === 204));
  assert.equal(emails.length, 1);
  assert.match(emails[0].text, /Error: one\nPage: #browse\nBrowser: Test browser/);
  assert.ok(emails[0].text.length < 2700);
  assert.doesNotMatch(emails[0].text, /private words/);
});

test('a browser report that makes no sense is refused or trimmed, never an error', async () => {
  assert.equal((await send('{}', { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await send('{"message":')).status, 400);
  assert.equal((await send('x'.repeat(7000))).status, 413);
  for (const odd of ['null', '[]', '{"message":{"a":1}}']) assert.equal((await send(odd)).status, 204);
});

test('Claude failing is reported without the question, and reaching the day limit is reported', async () => {
  process.env.ANTHROPIC_API_KEY = 'not-a-real-key';
  const ask = () => read.POST(new Request('http://site/api/read', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: 'zebra swimmers' }),
  }));
  // Claude's client uses the same fetch, so its request fails the check on the address above.
  assert.equal((await ask()).status, 502);
  assert.equal(emails.length, 1);
  assert.match(emails[0].subject, /could not read a question/);
  assert.doesNotMatch(emails[0].text, /zebra/);
  for (let i = 0; i < PER_DAY; i++) await limitReached(`10.0.0.${i}`, 'key');
  assert.equal((await ask()).status, 429);
  assert.match(emails[1].subject, /limit of questions/);
});

test('the privacy policy names everyone the site sends data to', () => {
  const file = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
  const policy = file('privacy.html');
  for (const company of ['Anthropic', 'Vercel', 'Google', 'Resend']) assert.ok(policy.includes(company));
  assert.ok(file('index.html').includes('href="privacy.html"'));
});
