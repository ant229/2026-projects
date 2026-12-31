// Checks search() against a second calculation made straight from the swims file, sharing no code with app/data.js.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { clean, search } from '../app/filters.js';
import { store } from './helpers.js';
import { random } from './random.js';

const read = (name) => readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8');
const { swimmers, meets, asOf } = JSON.parse(read('core.json'));
const starts = new Map(meets.map((m) => [String(m.id), m.start]));

const races = new Map(); // "swimmer event" -> every legal swim
for (const row of read('swims.csv').trim().split('\n').slice(1)) {
  const [swimmer, meet, event, , offset, , , place, , time, splits] = row.split(',');
  if (!Number(place)) continue; // disqualified
  const date = new Date(starts.get(meet));
  date.setUTCDate(date.getUTCDate() + Number(offset));
  const key = `${swimmer} ${event}`;
  if (!races.has(key)) races.set(key, []);
  races.get(key).push({ time: Number(time), date: date.toISOString().slice(0, 10), splits: splits.split(' ').map(Number) });
}
const quickest = (list) => Math.min(...list.map((r) => r.time));

/** The first of September that ends the season a date is in. */
const seasonEnd = (date) => `${Number(date.slice(0, 4)) + (date.slice(5) >= '09-01' ? 1 : 0)}-09-01`;
function dropped(list, since) {
  const cut = { season: '2026-09-01', year: `2025${asOf.slice(4)}`, career: seasonEnd(list.map((r) => r.date).sort()[0]) }[since];
  const before = list.filter((r) => r.date < cut);
  return before.length ? quickest(before) - quickest(list) : 0;
}

function fits(swimmer, f) {
  const [want] = f.wants;
  if (f.gender && swimmer.g !== f.gender) return false;
  if (f.grads.length && !f.grads.includes(swimmer.grad)) return false;
  if (f.committed !== null && f.committed !== (swimmer.commit !== null)) return false;
  if (f.gpaMin !== null && swimmer.gpa < f.gpaMin) return false;
  const list = races.get(`${swimmer.id} ${want.events[0]}`);
  if (!list) return false;
  const inTime = (time) => (want.under === null || time < want.under) && (want.atLeast === null || time >= want.atLeast);
  const [split] = want.splits;
  if (split) return list.some((r) => inTime(r.time) && r.splits[split.which - 1] < split.under);
  if (!inTime(quickest(list))) return false;
  if (!want.drop) return true;
  const drop = dropped(list, want.drop.since);
  return drop > 0 && drop >= (want.drop.seconds ?? 0) * 100;
}

test('a thousand searches find exactly the swimmers the raw results say they should', () => {
  const { pick, chance, number } = random(7);
  let answered = 0;
  for (let i = 0; i < 1000; i++) {
    const event = pick(store.events);
    const field = swimmers.map((s) => races.get(`${s.id} ${event}`)).filter(Boolean);
    const times = field.map(quickest).sort((a, b) => a - b);
    const laps = Number(event.split('-')[0]) / 50;
    // Limits sit exactly on real times, where "under" and "or faster" differ.
    const want = { events: [event], under: chance(0.6) ? pick(times) + pick([0, 1]) : null, atLeast: chance(0.2) ? pick(times.slice(0, times.length / 2)) : null };
    if (laps > 1 && chance(0.4)) {
      const which = 1 + Math.floor(number() * laps);
      want.splits = [{ which, size: 50, under: pick(field)[0].splits[which - 1] }];
    } else if (chance(0.4)) want.drop = { since: pick(['season', 'year', 'career']), seconds: pick([null, 1, 2.5]) };
    const f = clean({
      gender: pick(['M', 'F', null]), grads: chance(0.3) ? [pick([2027, 2028, 2029, 2030])] : [], committed: pick([null, null, true, false]),
      gpaMin: chance(0.3) ? pick([3, 3.4]) : null, wants: [want],
    }, store);
    const expected = swimmers.filter((s) => fits(s, f)).map((s) => s.id).sort();
    assert.deepEqual(search(store, f).rows.map((r) => r.swimmer.id).sort(), expected, JSON.stringify(f));
    if (expected.length) answered += 1;
  }
  assert.ok(answered > 600, 'most of these searches should find somebody');
});
