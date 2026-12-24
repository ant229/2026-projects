import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askClaude } from '../app/claude.js';
import { lineOf, similarSplits } from '../app/data.js';
import { chips, clean, search } from '../app/filters.js';
import { clock, fullName, readClock } from '../app/format.js';
import { readQuestion } from '../app/reader.js';
import { store } from './helpers.js';

const words = (question, previous = null) => {
  const { filters, unread } = readQuestion(question, store, previous);
  return { chips: chips(clean(filters, store), store).map((c) => c.words), unread, filters: clean(filters, store) };
};

const QUESTIONS = {
  'Uncommitted 2027 and 2028 women under 1:55 in the 200 free who dropped time this season':
    ['Women', 'Class of 2027 or 2028', '200 free, under 1:55.00, dropped time this season', 'Uncommitted'],
  'Breaststrokers who would score at our conference meet': ['100 breast or 200 breast, scores at our conference meet'],
  'Junior boys who go under 48 in the 100 free and 1:45 in the 200 free':
    ['Men', 'Class of 2028', '100 free, under 48.00', '200 free, under 1:45.01'],
  'Who fills our gaps? 3.5 GPA or higher': ['Scores in an event where we have a gap', 'GPA 3.5 or higher'],
  'Women who close hard in the 500 free': ['Women', '500 free, finishes strong (top quarter)'],
  'Texas or Florida sprinters under 21.5 in the 50 free, at least 6\'2"': ['FL, TX', '50 free, under 21.50', '6\'2" or taller'],
  '100 or 200 back, dropped at least 2% in the last year': ['100 back or 200 back, dropped at least 2% in the last 12 months'],
  '200 IM between 1:50 and 1:55': ['200 IM, from 1:50.00 to under 1:55.00'],
  '2:05 or faster 200 breast boys': ['Men', '200 breast, under 2:05.01'],
  'long course 400 free under 4:10': ['400 free LCM, under 4:10.00'],
  '500 free under 4:50, 200 free under 1:45 and uncommitted': ['500 free, under 4:50.00', '200 free, under 1:45.00', 'Uncommitted'],
  'men with at least 3 events that would score': ['Men', 'Would score in 3 or more events'],
  'swimmers from Arizona': ['AZ'],
  'IMers who make the A final': ['200 IM or 400 IM, makes our conference A final'],
};
for (const [question, expected] of Object.entries(QUESTIONS)) {
  test(`reads: ${question}`, () => {
    const read = words(question);
    assert.deepEqual(read.chips, expected);
    assert.deepEqual(read.unread, []);
  });
}

test('says which words it could not use', () => {
  assert.deepEqual(words('100 fly girls with great underwaters').unread, ['underwaters']);
  assert.deepEqual(words('fastest 50 free boys in 2026').unread, ['in 2026']);
  assert.deepEqual(words('best 75 free').unread, ['75 free']);
});

test('never reads a "not" as its opposite', () => {
  for (const [question, chipsLeft, phrase] of [
    ['swimmers not from Texas', [], 'not from texas'], ['swimmers not from Texas or Florida', [], 'not from texas or florida'],
    ['not seniors', [], 'not seniors'], ['women who have not dropped time', ['Women'], 'not dropped time'],
    ['least improved women', [], 'least improved women'], ["men who don't swim the 100 fly, class of 2028", ['Men', 'Class of 2028'], "don't swim the 100 fly"],
    ['everyone except juniors', [], 'except juniors'], ['never committed to anything but from Ohio', ['OH', 'Uncommitted'], null],
    ['women under 3.0 GPA', ['Women'], 'under 3.0 gpa'], ['men with a GPA below 3', ['Men'], 'gpa below 3'], ['girls, 3.2 GPA or lower', ['Women'], '3.2 gpa or lower'],
    ['women not from Texas under 23.5 in the 50 free', ['Women'], 'not from texas under 23.5 in the 50 free'],
    ['men, not seniors under 48.5 in the 100 free', ['Men'], 'not seniors under 48.5 in the 100 free'],
    ['women without a 3.5 GPA', ['Women'], 'without a 3.5 gpa'], ['women, no more than a 3.5 GPA', ['Women'], 'no more than a 3.5 gpa'],
    ["women who hasn't broken 50.00 in the 100 free", ['Women'], "hasn't broken 50.00 in the 100 free"],
    ['women with a GPA of 3.0 max', ['Women'], 'gpa of 3.0 max'], ['nobody over 23 in the 50 free', [], 'nobody over 23 in the 50 free'],
  ]) {
    const read = words(question);
    assert.deepEqual(read.chips, chipsLeft, question);
    if (phrase) assert.deepEqual(read.unread, [phrase], question);
  }
  for (const question of ["women who hasn't committed", "haven't committed yet women", 'women, not yet committed']) {
    assert.deepEqual(words(question).chips, ['Women', 'Uncommitted'], question);
  }
  assert.deepEqual(words('men with at least a 3.5 GPA').chips, ['Men', 'GPA 3.5 or higher']);
});

test('a time before "and" or "or" is not a distance', () => {
  const read = (question, expected) => {
    const got = words(question);
    assert.deepEqual(got.chips, expected, question);
    assert.deepEqual(got.unread, [], question);
    return got.filters;
  };
  const either = read('100 free under 50 or 200 free under 1:50', ['100 free, under 50.00; or 200 free, under 1:50.00']);
  read('under 50 in the 100 free or 1:50 in the 200 free', ['100 free, under 50.00; or 200 free, under 1:50.01']);
  read('100 free under 48 and 200 free under 1:45 men', ['Men', '100 free, under 48.00', '200 free, under 1:45.00']);
  read('100 free in 50 or 200 free in 1:50', ['100 free, under 50.01; or 200 free, under 1:50.01']);
  read('100 fly or 100 back under 55', ['100 fly or 100 back, under 55.00']);
  read('men sub 21 in the 50', ['Men', '50 free, under 21.00']);
  const fast = (s, event, limit) => lineOf(store, s, event)?.best.time < limit;
  const expected = store.swimmers.filter((s) => fast(s, '100-free-Y', 5000) || fast(s, '200-free-Y', 11000)).map((s) => s.id);
  assert.deepEqual(search(store, either).rows.map((r) => r.swimmer.id).sort(), expected);
});

test('a long run of digits is read quickly', () => {
  const started = performance.now();
  readQuestion('1'.repeat(300), store);
  readQuestion('100 '.repeat(75), store);
  assert.ok(performance.now() - started < 500);
});

test('a follow-up narrows the last search', () => {
  const first = words('women under 1:55 in the 200 free').filters;
  assert.deepEqual(words('only uncommitted ones from Ohio', first).chips, ['Women', 'OH', '200 free, under 1:55.00', 'Uncommitted']);
  assert.deepEqual(words('just 1:52 or faster in the 200 free', first).chips, ['Women', '200 free, under 1:52.01']);
  assert.deepEqual(words('men in the 100 fly', first).chips, ['Men', '100 fly']);
  const either = words('100 free under 50 or 200 free under 1:50').filters;
  assert.deepEqual(words('only 200 free under 1:49', either).chips, ['200 free, under 1:49.00']);
});

test('results meet every filter, in order', () => {
  const { rows } = search(store, words('uncommitted women under 1:55 in the 200 free, GPA 3.4 or higher').filters);
  assert.ok(rows.length > 3);
  let last = 0;
  for (const { swimmer, matches } of rows) {
    assert.equal(swimmer.g, 'F');
    assert.equal(swimmer.commit, null);
    assert.ok(swimmer.gpa >= 3.4 && matches[0].best.time < 11500 && matches[0].best.time >= last);
    last = matches[0].best.time;
  }
  const everyone = store.swimmers.filter((s) => s.g === 'F' && !s.commit && s.gpa >= 3.4 && lineOf(store, s, '200-free-Y')?.best.time < 11500);
  assert.equal(rows.length, everyone.length);
});

test('time drops compare with swims from before this season', () => {
  const { rows } = search(store, words('biggest drops in the 100 fly this season').filters);
  for (const { matches: [line] } of rows) {
    const before = line.swims.filter((s) => s.date < '2026-09-01').map((s) => s.time);
    const since = line.swims.filter((s) => s.date >= '2026-09-01').map((s) => s.time);
    assert.equal(line.drop.season, Math.min(...before) - Math.min(...since));
  }
});

test('similar swimmers exclude the swimmer and the other gender', () => {
  const target = store.swimmers[10];
  const { rows } = search(store, words(`swimmers similar to ${fullName(target)}`).filters);
  assert.ok(rows.length && rows.every((r) => r.swimmer !== target && r.swimmer.g === target.g));
});

test('two names open a comparison', () => {
  const [a, b] = store.swimmers;
  assert.equal(readQuestion(`compare ${fullName(a)} and ${fullName(b)}`, store).open, `compare-${a.id}-${b.id}`);
});

test("Claude's answer is checked before it is used", async () => {
  const sample = (answer) => ({ json: async () => answer });
  const good = await askClaude(sample({ filters: { gender: 'F', grads: ['x', 2028], hack: 1, wants: [{ events: ['200-free-Y', 'nope'], under: 11000 }] }, unread: ['nice kids'] }), 'q', store, null);
  assert.deepEqual(good.filters.grads, [2028]);
  assert.deepEqual(good.filters.wants[0].events, ['200-free-Y']);
  assert.equal('hack' in good.filters, false);
  const unknown = await askClaude(sample({ filters: { gender: 'F', wants: [{ events: ['75-free-Y'], under: 4000, final: 'C' }] } }), 'q', store, null);
  assert.deepEqual([unknown.filters.wants, unknown.unread], [[], ['75-free-Y']]);
  assert.deepEqual(good.unread, ['nice kids', 'nope']);
  const loose = await askClaude(sample({ filters: { gender: 'F', wants: [{ under: 5000 }, { or: [{ events: ['100-fly-Y'], under: 5500 }] }] } }), 'q', store, null);
  assert.deepEqual(chips(loose.filters, store).map((c) => c.words), ['Women', '100 fly, under 55.00']);
  assert.deepEqual(loose.unread, ['a time with no event']);
  await assert.rejects(askClaude(sample('sorry'), 'q', store, null));
});

test('sample data hangs together', () => {
  assert.equal(readClock('1:44.52'), 10452);
  assert.equal(clock(10405), '1:44.05');
  for (const swims of store.swimsOf.values()) for (const swim of swims) {
    if (swim.splits.length) assert.equal(swim.splits.reduce((a, b) => a + b, 0), swim.time);
    assert.ok(swim.date <= store.asOf);
  }
  for (const relays of store.relaysAt.values()) for (const relay of relays) {
    assert.equal(new Set(relay.members).size, 4);
    assert.equal(relay.legs.reduce((a, b) => a + b, 0), relay.time);
  }
  const swim = store.swimsOf.get(1001).find((s) => s.splits.length === 4);
  assert.ok(Math.abs(similarSplits(store, swim).reduce((a, b) => a + b, 0) - swim.time) < 1);
});
