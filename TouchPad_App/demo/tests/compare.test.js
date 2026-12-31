import assert from 'node:assert/strict';
import { test } from 'node:test';
import { droppedWants } from '../app/filters.js';
import { readQuestion } from '../app/reader.js';
import { expected, isRight } from '../scripts/compare_models.js';
import { QUESTIONS } from '../scripts/compare_questions.js';
import { store } from './helpers.js';

test('every comparison question needs Claude, and its answer is a search the page can run', () => {
  for (const item of QUESTIONS) {
    const current = item.current && expected(item.current);
    const rules = readQuestion(item.q, store, current);
    assert.ok(rules.unread.length, `the built-in rules already read “${item.q}”`);
    for (const means of [item.means, ...(item.any ?? [])]) {
      const events = means.wants?.map((w) => ({ ...w, events: w.events.map((e) => (/-[YL]$/.test(e) ? e : `${e}-Y`)) }));
      assert.deepEqual(droppedWants({ wants: events }, store), [], item.q);
      assert.equal(expected(means).wants.length, means.wants?.length ?? 0, item.q);
    }
  }
});

test('an answer counts only when it finds the same swimmers and admits what it left out', () => {
  const item = QUESTIONS.find(({ q }) => q.includes('great underwaters'));
  const filters = expected(item.means);
  assert.equal(isRight(item, { filters: { ...filters, sort: 'time' }, unread: ['great underwaters'] }), true);
  assert.equal(isRight(item, { filters, unread: [] }), false);
  assert.equal(isRight(item, { filters: { ...filters, gender: 'M' }, unread: ['great underwaters'] }), false);
});
