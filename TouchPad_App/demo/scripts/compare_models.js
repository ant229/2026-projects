// Compares how well Claude models read questions, what they cost and how long they take.
//
//   npm run compare
//
// It spends real money on your key, which it reads from ANTHROPIC_API_KEY or an `ant auth login` sign-in.
// Prices are from platform.claude.com/docs/en/about-claude/pricing on 31 December 2026, in dollars per million tokens.

import { isDeepStrictEqual } from 'node:util';
import { readFile } from 'node:fs/promises';
import Anthropic from '@anthropic-ai/sdk';
import { vocabulary } from '../app/claude.js';
import { clean } from '../app/filters.js';
import { currentSearch, readWithClaude } from '../server/reader.js';
import { QUESTIONS } from './compare_questions.js';

const PRICES = {
  'claude-opus-5-6': { input: 4, output: 20, cache_write: 5, cache_read: 0.2 },
  'claude-sonnet-5-6': { input: 2, output: 10, cache_write: 2.5, cache_read: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cache_write: 0.125, cache_read: 0.01 },
};
const SETUPS = [
  ['claude-opus-5-6', 'low'],
  ['claude-sonnet-5-6', 'low'],
  ['claude-haiku-5-5', 'low'], // what the site uses now
  ['claude-haiku-5-5', 'medium'],
];
const AT_ONCE = 4;
const ROUNDS = 2; // a model can read the same question differently twice

const facts = JSON.parse(await readFile(new URL('../data/facts.json', import.meta.url), 'utf8'));
const store = vocabulary(facts);

const inYards = (event) => (/-[YL]$/.test(event) ? event : `${event}-Y`);
export const expected = (means) => clean({ ...means, wants: means.wants?.map((w) => ({ ...w, events: w.events.map(inYards) })) }, store);
/** The part of a search that decides who is found. Order and length of the list are left out. */
const meaning = ({ sort, limit, ...f }) => ({
  ...f, states: [...f.states].sort(), wants: f.wants.map((w) => ({ ...w, events: [...w.events].sort() })).sort((a, b) => a.events.join().localeCompare(b.events.join())),
});
export function isRight({ means, unread = false, any = [] }, answer) {
  return [{ means, unread }, ...any.map(({ unread: said = false, ...other }) => ({ means: other, unread: said }))]
    .some((right) => right.unread === answer.unread.length > 0 && isDeepStrictEqual(meaning(expected(right.means)), meaning(answer.filters)));
}

async function ask(claude, model, effort, item) {
  let usage;
  // Passes the request on, and keeps the bill.
  const client = { beta: { messages: { create: async (...args) => { const reply = await claude.beta.messages.create(...args); usage = reply.usage; return reply; } } } };
  const started = performance.now();
  let answer = null;
  let problem = null;
  try {
    answer = await readWithClaude({ question: item.q, current: currentSearch(item.current && expected(item.current), facts), facts, client, model, effort });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) throw error; // every other question would fail too
    problem = error.message;
  }
  const price = PRICES[model];
  const cost = usage ? (usage.input_tokens * price.input + usage.output_tokens * price.output
    + (usage.cache_creation_input_tokens ?? 0) * price.cache_write + (usage.cache_read_input_tokens ?? 0) * price.cache_read) / 1e6 : 0;
  return { item, answer, problem, cost, seconds: (performance.now() - started) / 1000, right: Boolean(answer) && isRight(item, answer) };
}

async function compare() {
  const claude = new Anthropic({ timeout: 60_000 });
  const table = [];
  for (const [model, effort] of SETUPS) {
    const waiting = Array.from({ length: ROUNDS }, () => QUESTIONS).flat();
    const results = [await ask(claude, model, effort, waiting.shift())]; // the first call fills the cache the rest read
    await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (waiting.length) results.push(await ask(claude, model, effort, waiting.shift())); }));
    const mean = (key) => results.reduce((sum, r) => sum + r[key], 0) / results.length;
    table.push({
      model, effort, right: `${results.filter((r) => r.right).length} of ${results.length}`,
      'cost of 1,000 questions': `$${(mean('cost') * 1000).toFixed(2)}`, 'average wait': `${mean('seconds').toFixed(1)} s`,
    });
    console.log(`\n${model}, ${effort} effort, got these wrong:`);
    for (const { item, answer, problem } of results.filter((r) => !r.right)) {
      const found = answer && Object.fromEntries(Object.entries(answer.filters).filter(([, v]) => v !== null && v !== false && v.length !== 0));
      console.log(`  ${item.q}\n    ${problem ?? JSON.stringify({ filters: found, unread: answer.unread })}`);
    }
  }
  console.table(table);
}

if (import.meta.main ?? process.argv[1]?.endsWith('compare_models.js')) await compare();
