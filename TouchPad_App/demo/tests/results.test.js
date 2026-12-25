import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clean } from '../app/filters.js';
import { sortedSearch } from '../app/pages/search.js';
import { readQuestion } from '../app/reader.js';
import { store } from './helpers.js';

const results = (question, sort = null) => sortedSearch(store, { ...clean(readQuestion(question, store).filters, store), sort });
const names = ({ sorts }) => Object.fromEntries(sorts);

test('results in one event can be sorted by fastest', () => {
  const found = results('women in the 100 fly', 'time');
  const times = found.rows.map((r) => r.matches[0].best.time);
  assert.equal(names(found).time, 'Fastest');
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
});

for (const question of ['uncommitted women 3.5 GPA', '100 free under 50 or 200 free under 1:50', 'who fills our gaps?']) {
  test(`times in different events are never ranked by the clock: ${question}`, () => {
    const found = results(question, 'time');
    assert.ok(new Set(found.rows.map((r) => r.matches[0].event)).size > 1);
    assert.equal(names(found).time, undefined);
    assert.equal(found.sort, 'points');
    assert.deepEqual(found.rows, results(question, 'points').rows);
  });
}

test('with several requirements, fastest names the event it sorts by', () => {
  assert.equal(names(results('men under 48 in the 100 free and 1:45 in the 200 free')).time, 'Fastest 100 free');
});

test('the sort in use is always in the menu, and so is the one the search started with', () => {
  for (const question of ['uncommitted women 3.5 GPA', 'women who close hard in the 500 free', 'who fills our gaps?', `swimmers similar to ${store.swimmers[0].first} ${store.swimmers[0].last}`]) {
    const first = results(question);
    assert.ok(names(first)[first.sort], question);
    assert.ok(names(results(question, 'gpa'))[first.sort], question);
  }
});
