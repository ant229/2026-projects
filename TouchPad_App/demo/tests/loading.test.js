import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askClaude } from '../app/claude.js';
import { loadStore } from '../app/data.js';
import { store } from './helpers.js';

const file = (name) => readFileSync(new URL(`../${name}`, import.meta.url));
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** Serve the real files, except where `odd(name, attempt)` returns a reply of its own. */
function serve(odd = () => null) {
  const asked = {};
  globalThis.fetch = async (name, options) => {
    asked[name] = (asked[name] ?? 0) + 1;
    return await odd(name, asked[name], options) ?? new Response(file(name));
  };
  return asked;
}
const quick = { patience: 40, pauses: [1, 1] };
const load = (progress = () => {}) => loadStore(progress, quick);
const onSwims = (reply) => (name, ...rest) => (name.includes('swims') ? reply(...rest) : null);

test('loads everything and reports progress against a total', async () => {
  serve();
  let last;
  const loaded = await load((...now) => { last = now; });
  assert.equal(loaded.swimCount, store.swimCount);
  assert.equal(last[0], last[1]);
});

test('tries again by itself after a server error or a lost connection', async () => {
  const asked = serve(onSwims((attempt) => {
    if (attempt === 1) return new Response('', { status: 503 });
    if (attempt === 2) throw new TypeError('Failed to fetch');
    return null;
  }));
  assert.equal((await load()).swimCount, store.swimCount);
  assert.equal(asked['data/swims.csv'], 3);
});

test('gives up after three tries and says what happened', async () => {
  const asked = serve(onSwims(() => new Response('', { status: 500 })));
  await assert.rejects(load(), /server answered with error 500/);
  assert.equal(asked['data/swims.csv'], 3);
});

test('a file cut short is an error, never a smaller list of swimmers', async () => {
  serve(onSwims(() => new Response(file('data/swims.csv').subarray(0, 1500003))));
  await assert.rejects(load(), /Only part of the sample data arrived/);
});

test('an out-of-date or cut-off first file is fetched again, past the cache', async () => {
  const without = (key) => JSON.stringify({ ...JSON.parse(file('data/core.json')), [key]: undefined });
  for (const bad of [without('bytes'), without('college'), file('data/core.json').subarray(0, 5000)]) {
    serve((name, attempt, { cache }) => (name.includes('core') && cache !== 'reload' ? new Response(bad) : null));
    assert.equal((await load()).swimCount, store.swimCount);
  }
});

test('a Wi-Fi sign-in page is named as one, and is not asked for again', async () => {
  for (const name of ['core', 'swims']) {
    const asked = serve((f) => (f.includes(name) ? new Response('<html>Welcome, guest</html>') : null));
    await assert.rejects(load(), /may need you to sign in/);
    assert.equal(asked[Object.keys(asked).find((f) => f.includes(name))], 1);
  }
});

test('stops waiting when nothing arrives', async () => {
  serve(onSwims((_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  })));
  await assert.rejects(load(), /stopped arriving/);
});

test('waiting for Claude ends on time or when the coach moves on, even if the host ignores it', async () => {
  const silent = () => new Promise(() => {});
  await assert.rejects(askClaude(silent, 'q', store, null, { timeout: 10 }), /Stopped waiting/);
  const controller = new AbortController();
  const asked = askClaude(silent, 'q', store, null, { signal: controller.signal });
  controller.abort();
  await assert.rejects(asked, /Stopped waiting/);
});
