// The questions in the SwimCloud demo script. Their answers must not change without the script changing too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linesOf, lineOf, seasonBests } from '../app/data.js';
import { clean, search } from '../app/filters.js';
import { clock, fullName } from '../app/format.js';
import { readQuestion } from '../app/reader.js';
import { store } from './helpers.js';

const SCRIPT = [
  ['Uncommitted women under 1:55 in the 200 free who dropped 2 seconds this season', 10, 'Leona Hartsong'],
  ['Men under 29.5 in the second 50 of a 100 breaststroke', 5, 'Luca Ravensholt'],
  ['2027 women who split under 23.5 on the 200 free relay', 4, 'Vera Umberton'],
  ['Uncommitted 2027 women with a last 50 under 28 in the 200 free who dropped 4 seconds this season', 1, 'Ivy Rutherglen'],
];
for (const [question, count, first] of SCRIPT) {
  test(`script: ${question}`, () => {
    const { filters, unread } = readQuestion(question, store);
    assert.deepEqual(unread, []); // so it never has to wait for Claude
    const { rows } = search(store, clean(filters, store));
    assert.equal(rows.length, count);
    assert.equal(fullName(rows[0].swimmer), first);
  });
}

test('script: the swimmer it ends on improves every season', () => {
  const ivy = store.swimmers.find((s) => fullName(s) === 'Ivy Rutherglen');
  assert.equal(linesOf(store, ivy).find((l) => l.event.endsWith('Y')).event, '200-free-Y'); // the event their page opens on
  const line = lineOf(store, ivy, '200-free-Y');
  assert.deepEqual(seasonBests(line).map((s) => clock(s.swim.time)), ['1:59.52', '1:56.16', '1:55.41', '1:50.29']);
  assert.deepEqual(line.best.splits.map(clock), ['26.19', '28.39', '28.19', '27.52']);
});
