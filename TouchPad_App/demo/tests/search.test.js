import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askClaude } from '../app/claude.js';
import { lineOf, similarSplits } from '../app/data.js';
import { chips, clean, droppedWants, search } from '../app/filters.js';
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
    ['Men', 'Class of 2028', '100 free, under 48.00', '200 free, 1:45.00 or faster'],
  'Who fills our gaps? 3.5 GPA or higher': ['Scores in an event where we have a gap', 'GPA 3.5 or higher'],
  'Women who close hard in the 500 free': ['Women', '500 free, finishes strong (top quarter)'],
  'Texas or Florida sprinters under 21.5 in the 50 free, at least 6\'2"': ['FL, TX', '50 free, under 21.50', '6\'2" or taller'],
  '100 or 200 back, dropped at least 2% in the last year': ['100 back or 200 back, dropped at least 2% in the last 12 months'],
  '200 IM between 1:50 and 1:55': ['200 IM, from 1:50.00 to under 1:55.00'],
  'Men who dropped at least 1.5 seconds in the 100 breast in the last 12 months': ['Men', '100 breast, dropped at least 1.50 s in the last 12 months'],
  'biggest drop 100 free women': ['Women', '100 free, dropped time this season'],
  'men who dropped 60 seconds in the 1650': ['Men', '1650 free, dropped at least 60.00 s this season'],
  'men 200 fly 1:48-1:52': ['Men', '200 fly, from 1:48.00 to under 1:52.00'],
  'women 100 back 55.5 to 57.5': ['Women', '100 back, from 55.50 to under 57.50'],
  'Women between 1:55 and 1:50 in the 200 free': ['Women', '200 free, from 1:50.00 to under 1:55.00'],
  'Girls who have gone 2:00.5 in the 200 back': ['Women', '200 back, 2:00.50 or faster'],
  '2:05 or faster 200 breast boys': ['Men', '200 breast, 2:05.00 or faster'],
  'long course 400 free under 4:10': ['400 free LCM, under 4:10.00'],
  '500 free under 4:50, 200 free under 1:45 and uncommitted': ['500 free, under 4:50.00', '200 free, under 1:45.00', 'Uncommitted'],
  'men with at least 3 events that would score': ['Men', 'Would score in 3 or more events'],
  'swimmers from Arizona': ['AZ'],
  'IMers who make the A final': ['200 IM or 400 IM, makes our conference A final'],
  'men in the 200 free and 4:30 or faster 500 free': ['Men', '200 free', '500 free, 4:30.00 or faster'],
  '100 free under 48 50 free under 21': ['100 free, under 48.00', '50 free, under 21.00'],
  'men who swim under 21 in the 50 and under 46 in the 100': ['Men', '50 free, under 21.00', '100 free, under 46.00'],
  'backstrokers under 50 in the 100': ['100 back, under 50.00'],
  '50 yard back 25.5 or faster': ['50 back, 25.50 or faster'],
  'women under 2 minutes in the 200 fly': ['Women', '200 fly, under 2:00.00'],
  'under 1 minute and 5 seconds in the 100 breast': ['100 breast, under 1:05.00'],
  'men 100 free under 45 seconds': ['Men', '100 free, under 45.00'],
  'women who split 27.5 seconds or better on the last 50 of the 200 free': ['Women', '200 free, last 50 27.50 or faster'],
  'who dropped 2 minutes in the 1650': ['1650 free, dropped at least 120.00 s this season'],
  'women who dropped .5 in the 50 free': ['Women', '50 free, dropped at least 0.50 s this season'],
  '50 free 20.9 men': ['Men', '50 free, 20.90 or faster'],
  '100 fly 55-57 women': ['Women', '100 fly, from 55.00 to under 57.00'],
  '100 breast 58 to 1:00 men': ['Men', '100 breast, from 58.00 to under 1:00.00'],
  '200 meter free under 2:00': ['200 free LCM, under 2:00.00'],
  '50m freestyle under 25': ['50 free LCM, under 25.00'],
  '100 yard free under 48': ['100 free, under 48.00'],
  '200 free women with a 3.5 GPA under 1:55': ['Women', '200 free, under 1:55.00', 'GPA 3.5 or higher'],
  'GPA above 3.75': ['GPA 3.75 or higher'],
  'a 4.0 student': ['GPA 4.0 or higher'],
  'men taller than 190 cm': ['Men', '6\'3" or taller'],
  'engineering majors': ['Interested in engineering'],
  'WOMEN IN THE 200 FREE OR 200 FLY FOR ME': ['Women', '200 free or 200 fly'],
  "Rutherglen's times": ['Name: Rutherglen'],
};
for (const [question, expected] of Object.entries(QUESTIONS)) {
  test(`reads: ${question}`, () => {
    const read = words(question);
    assert.deepEqual(read.chips, expected);
    assert.deepEqual(read.unread, []);
  });
}

const SPLITS = {
  'swimmers who split faster than 29.5 in their second 50 of a 100 breastroke': ['100 breast, second 50 under 29.50'],
  'uncomitted men who split under 1:04 in the second 100 of their 200 breastroke': ['Men', '200 breast, second 100 under 1:04.00', 'Uncommitted'],
  'second 50 of a 100 breast under 29.5': ['100 breast, second 50 under 29.50'],
  '100 breast with a second 50 under 29.5': ['100 breast, second 50 under 29.50'],
  'women who split 29.5 or better on the last 50 of the 100 breast stroke': ['Women', '100 breast, last 50 29.50 or faster'],
  'men with a 23.5 second 50 in the 100 free': ['Men', '100 free, second 50 23.50 or faster'],
  '100 free under 50 with a second 50 under 25.5': ['100 free, under 50.00, second 50 under 25.50'],
  '100 free, first 50 under 23 and second 50 under 25': ['100 free, first 50 under 23.00, second 50 under 25.00'],
  'under 23 in the first 50 and under 25 in the second 50 of the 100 free': ['100 free, first 50 under 23.00, second 50 under 25.00'],
  'women who come home under 57 in the 200 free': ['Women', '200 free, second half under 57.00'],
  'girls out in 53 in the 200 free': ['Women', '200 free'],
  'girls who go out in 53 in the 200 free': ['Women', '200 free, first half 53.00 or faster'],
  'back half under 1:00 in the 200 fly': ['200 fly, second half under 1:00.00'],
  'fastest third 50 in the 200 back': ['200 back, third 50'],
  'men under 31 on the breast leg of the 200 IM': ['Men', '200 IM, breast leg under 31.00'],
  'men with a breast split under 1:08 in the 400 IM': ['Men', '400 IM, breast leg under 1:08.00'],
  'last 100 of the 500 free under 55': ['500 free, last 100 under 55.00'],
  '50 free relay splits under 21 men': ['Men', '50 free relay leg, under 21.00'],
  'women who split under 24 on a relay in the 50 free': ['Women', '50 free relay leg, under 24.00'],
  'fastest 200 free relay legs': ['50 free relay leg, 200 free relay'],
  'breast leg of the 200 medley relay under 27': ['50 breast relay leg, under 27.00'],
  'men who split 45 in the 400 free relay': ['Men', '100 free relay leg, 400 free relay, 45.00 or faster'],
  'women who can go 27 on a 50 breaststroke relay leg': ['Women', '50 breast relay leg, 27.00 or faster'],
  'someone to anchor our 400 medley relay': ['100 free relay leg, 400 medley relay'],
  'whose second half of the 200 breast is under 1:10': ['200 breast, second half under 1:10.00'],
  'Uncommitted women who would score in the 100 back at our conference meet': ['Women', '100 back, scores at our conference meet', 'Uncommitted'],
  'second 50 of a 100 breast women under 33': ['Women', '100 breast, second 50 under 33.00'],
  'second 50 of a 100 breast that is under 29.5': ['100 breast, second 50 under 29.50'],
  'second 50 of a 100 breast split under 29.5': ['100 breast, second 50 under 29.50'],
  'second 50 of a 100 breast for men under 29.5': ['Men', '100 breast, second 50 under 29.50'],
  'women with a second 50 under 33 in the 100 breast, under 1:04': ['Women', '100 breast, under 1:04.00, second 50 under 33.00'],
  'second 50 under 25 in the 100 free or 200 free': ['100 free or 200 free, second 50 under 25.00'],
  'second 50 of the 100 free or 200 free under 25': ['100 free or 200 free, second 50 under 25.00'],
  '100 free or 200 free with a second 50 under 25': ['100 free or 200 free, second 50 under 25.00'],
  'second 50 under 25 in the 100 free or 200 free under 1:45': ['100 free, second 50 under 25.00; or 200 free, under 1:45.00'],
  'second 50 under 25 in the 100 free and 200 free': ['100 free, second 50 under 25.00', '200 free, second 50 under 25.00'],
  'second 50 of the 100 free and 100 fly under 26': ['100 free, second 50 under 26.00', '100 fly, second 50 under 26.00'],
  'who can go 27 on a breaststroke relay leg': ['50 breast relay leg or 100 breast relay leg, 27.00 or faster'],
  'medley relay breaststrokers': ['50 breast relay leg or 100 breast relay leg'],
  'breaststrokers for our medley relay': ['50 breast relay leg or 100 breast relay leg'],
  'a breaststroker who can swim on our medley relay': ['50 breast relay leg or 100 breast relay leg'],
  '200 medley relay breaststroke under 28 women': ['Women', '50 breast relay leg, under 28.00'],
  '200 medley relay butterfliers': ['50 fly relay leg'],
  '200 IM under 2:00 with a breast leg under 34': ['200 IM, under 2:00.00, breast leg under 34.00'],
  'back leg of the 400 IM under 1:00 and free leg under 58': ['400 IM, back leg under 1:00.00, free leg under 58.00'],
  'breast leg in 27 on the 200 medley relay': ['50 breast relay leg, 27.00 or faster'],
  '200 free with a second 100 under 55 and under 50 in the 100 free': ['200 free, second 100 under 55.00', '100 free, under 50.00'],
  'dropped time in the 200 free with a second 100 under 52': ['200 free, second 100 under 52.00, dropped time this season'],
  'breast leg under 27 on the 200 medley relay': ['50 breast relay leg, under 27.00'],
  '100 free out under 25 and back under 27': ['100 free, first half under 25.00, second half under 27.00'],
  'men with a second 50 under 25 in the 100 free who dropped time this season': ['Men', '100 free, second 50 under 25.00, dropped time this season'],
  '50 breaststroke under 30 girls': ['Women', '50 breast, under 30.00'],
};
for (const [question, expected] of Object.entries(SPLITS)) {
  test(`reads: ${question}`, () => {
    const read = words(question);
    assert.deepEqual(read.chips, expected);
    if (!question.startsWith('girls out in')) assert.deepEqual(read.unread, []);
  });
}

test('finds everyone with the split, in any of their races', () => {
  const second = (swim) => swim.place && swim.splits[1] < 2950;
  const { rows } = search(store, words('swimmers who split faster than 29.5 in their second 50 of a 100 breastroke').filters);
  const expected = store.swimmers.filter((s) => lineOf(store, s, '100-breast-Y')?.swims.some(second)).map((s) => s.id);
  assert.ok(expected.length > 3);
  assert.deepEqual(rows.map((r) => r.swimmer.id).sort(), expected);
  let last = 0;
  for (const { matches: [{ split }] } of rows) {
    assert.deepEqual([split.name, split.time], ['second 50', split.swim.splits[1]]);
    assert.ok(split.time >= last);
    last = split.time;
  }
});

test('a time and its splits must come from one race', () => {
  const { rows } = search(store, words('100 free under 50 with a first 50 under 24 and a second 50 under 25.5').filters);
  assert.ok(rows.length);
  for (const { matches: [{ split: { swim } }] } of rows) assert.ok(swim.time < 5000 && swim.splits[0] < 2400 && swim.splits[1] < 2550);
});

test('a split that cannot be searched never widens the search', () => {
  for (const question of ['second 50 of the 50 free under 24', 'third 100 of the 200 fly', 'second 50 under 25']) {
    const read = words(question);
    assert.deepEqual(read.filters.wants, [], question);
    assert.equal(read.unread.length, 1, question);
  }
  assert.match(words('first 25 of the 50 free').unread[0], /every 50/);
  const raw = { wants: [{ events: ['50-free-Y'], splits: [{ which: 2, size: 50, under: 2400 }] }] };
  assert.deepEqual(clean(raw, store).wants, []);
});

test('reports what it cannot search instead of guessing', () => {
  const cases = {
    '200 free relay under 1:30': [/team's time/, []],
    '400 medley relay under 3:30': [/team's time/, []],
    'medley relay under 1:45': [/team's time/, []],
    'dropped 1 second in the second 50 of the 100 free': [/whole races/, ['100 free, second 50']],
    'men whose second 100 is faster than their first in the 200 free': [/faster than their first/, ['Men', '200 free, second 100']],
    'second 100 of the 200 free faster than their first 100': [/faster than their first 100/, ['200 free, second 100']],
    'second 50 under 25 in the 100 free, women under 24': [/which part/, ['Women', '100 free, second 50 under 25.00']],
    'women who would score in the 50 back': [/not an individual event/, ['Women', '50 back']],
    'breaststrokers under 28': [/nobody could swim/, ['100 breast or 200 breast']],
    'juniors exept women': [/except women/, ['Class of 2028']],
    'men faster than Ivy Rutherglen': [/faster than ivy rutherglen/, ['Men']],
    '100 free under 50 under 48': [/already has a time/, ['100 free, under 50.00']],
    'girls with a 4.5 GPA': [/up to 4.0/, ['Women']],
    'class of 2020 women': [/out of high school/, ['Women']],
    'girls whose best event is the 200 fly': [/best event/, ['Women', '200 fly']],
    '100 free long course under 55 and 200 free short course': [/not both/, ['100 free LCM, under 55.00', '200 free LCM']],
  };
  for (const [question, [report, chips]] of Object.entries(cases)) {
    const read = words(question);
    assert.equal(read.unread.length, 1, `${question}: ${read.unread}`);
    assert.match(read.unread[0], report);
    assert.deepEqual(read.chips, chips, question);
  }
  assert.match(words('every 50 under 30 in the 200 breast').unread[0], /nobody could swim/);
  assert.deepEqual(readQuestion('Caroline', store).corrected, []);
  assert.deepEqual(clean({ wants: [{ events: ['100-free-Y'], splits: [{ which: 1.5, size: 50 }] }] }, store).wants, []);
});

test('a follow-up adds a second split and replaces the same one', () => {
  const first = words('second 50 of the 100 breast under 33').filters;
  const both = readQuestion('and first 50 under 30 in the 100 breast', store, first).filters;
  assert.deepEqual(both.wants[0].splits.map((s) => [s.which, s.under]), [[2, 3300], [1, 3000]]);
  const again = readQuestion('and second 50 under 32 in the 100 breast', store, both).filters;
  assert.deepEqual(again.wants[0].splits.map((s) => [s.which, s.under]), [[1, 3000], [2, 3200]]);
  const short = readQuestion('only under 32 in the second 50', store, first).filters;
  assert.deepEqual(short.wants.map((w) => [w.events, w.splits[0].under]), [[['100-breast-Y'], 3200]]);
});

test('every event, asked for in plain words, returns swimmers of both genders', () => {
  const spoken = { free: 'freestyle', back: 'backstroke', breast: 'breaststroke', fly: 'butterfly', im: 'IM' };
  for (const event of store.events) {
    const [distance, stroke, course] = event.split('-');
    for (const who of ['men', 'women']) {
      const question = `fastest ${who} in the ${distance} ${spoken[stroke]}${course === 'L' ? ' long course' : ''}`;
      const read = words(question);
      assert.deepEqual([read.filters.wants.map((w) => w.events), read.unread], [[[event]], []], question);
      assert.ok(search(store, read.filters).rows.length >= 20, question);
    }
  }
  for (const leg of store.legEvents.filter((e) => e.endsWith('Y'))) {
    const [distance, stroke] = leg.split('-');
    // "200 free relay" names a relay of four 50s, so a 200 leg is asked for by its own relay.
    const read = words(leg === '200-free-leg-Y' ? 'fastest 800 free relay split' : `fastest ${distance} ${stroke} relay split`);
    assert.deepEqual(read.filters.wants.map((w) => w.events), [[leg]]);
    assert.ok(search(store, read.filters).rows.length >= 5, leg);
  }
});

test('corrects misspellings, says so, and leaves real words and names alone', () => {
  const corrected = (question) => readQuestion(question, store).corrected;
  assert.deepEqual(corrected('uncomitted breastroke'), [['uncomitted', 'uncommitted'], ['breastroke', 'breaststroke']]);
  assert.deepEqual(words('comitted sophmore buterfly girls').chips, ['Women', 'Class of 2029', '100 fly or 200 fly', 'Committed']);
  assert.deepEqual(corrected('great breathing, marine biology, strong underwaters, committee, delaware'), []);
  for (const s of store.swimmers) assert.deepEqual(corrected(fullName(s)), [], fullName(s));
});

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
  read('under 50 in the 100 free or 1:50 in the 200 free', ['100 free, under 50.00; or 200 free, 1:50.00 or faster']);
  read('100 free under 48 and 200 free under 1:45 men', ['Men', '100 free, under 48.00', '200 free, under 1:45.00']);
  read('100 free in 50 or 200 free in 1:50', ['100 free, 50.00 or faster; or 200 free, 1:50.00 or faster']);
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
  assert.deepEqual(words('just 1:52 or faster in the 200 free', first).chips, ['Women', '200 free, 1:52.00 or faster']);
  assert.deepEqual(words('men in the 100 fly', first).chips, ['Men', '100 fly']);
  const either = words('100 free under 50 or 200 free under 1:50').filters;
  assert.deepEqual(words('only 200 free under 1:49', either).chips, ['200 free, under 1:49.00']);
});

test('a follow-up about a time, a drop or a distance is about the event already on the page', () => {
  const after = (...questions) => questions.reduce((previous, question) => {
    const read = readQuestion(question, store, previous);
    assert.deepEqual(read.unread, [], question);
    return clean(read.filters, store);
  }, null);
  const shown = (...questions) => chips(after(...questions), store).map((c) => c.words);
  assert.deepEqual(shown('women under 1:55 in the 200 free', 'make it under 1:50'), ['Women', '200 free, under 1:50.00']);
  assert.deepEqual(shown('women in the 200 free', 'which of them dropped time'), ['Women', '200 free, dropped time this season']);
  assert.deepEqual(shown('breaststrokers', 'only the 100'), ['100 breast']);
  assert.equal(after('women in the 200 free', 'sort by gpa').sort, 'gpa');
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
  const sample = (answer) => async () => answer;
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
  const refused = await askClaude(sample({ filters: { gender: 'F', gpaMin: 4.5, grads: ['senior'] } }), 'q', store, null);
  assert.deepEqual(refused.unread, ['a class year it could not use', 'a GPA it could not use']);
});

test('a free relay question never counts the last leg of a medley relay', () => {
  const swims = (question) => search(store, words(question).filters).rows.map((r) => r.matches[0].best);
  const free = swims('women under 24 on the 200 free relay');
  const medley = swims('women under 24 anchoring the 200 medley relay');
  assert.ok(free.length && free.every((s) => s.relay === '200-free-relay-Y'));
  assert.ok(medley.length && medley.every((s) => s.relay === '200-medley-relay-Y'));
});

test('either kind of relay shares one time', () => {
  for (const question of ['women 200 free relay or 200 medley relay free leg under 24', 'women who anchor a 200 medley relay or swim a 200 free relay under 24']) {
    const { filters, unread } = words(question);
    assert.deepEqual(unread, []);
    const { rows } = search(store, filters);
    assert.equal(rows.length, 32);
    assert.ok(rows.every((r) => r.matches[0].best.time < 2400));
  }
});

test('a relay from Claude that no event can match is reported, never dropped', () => {
  for (const events of [[], ['100-free-Y'], ['50-breast-leg-Y']]) {
    const raw = { gender: 'F', wants: [{ events, relay: 'free' }] };
    assert.deepEqual(clean(raw, store).wants, []);
    assert.deepEqual(droppedWants(raw, store), ['a relay with no matching leg']);
  }
});

test('an improvement from one time to another is reported, not read as a range', () => {
  const read = words('Men who dropped from 1:45 to 1:40 in the 200 free');
  assert.deepEqual(read.chips, ['Men', '200 free, dropped time this season']);
  assert.match(read.unread.join(), /from 1:45 to 1:40/);
  for (const [verb, pair] of [['went', '1:45 to 1:40'], ['went', '2:05.5 to 1:59'], ['swam', '48.5 to 46.5'], ['have gone', '1:45 to 1:40']]) {
    const spoken = words(`men who ${verb} ${pair} in the 200 free`);
    assert.deepEqual(spoken.chips, ['Men', '200 free']);
    assert.match(spoken.unread.join(), new RegExp(pair));
  }
});

test('sample data hangs together', () => {
  assert.equal(readClock('1:44.52'), 10452);
  assert.equal(clock(10405), '1:44.05');
  assert.equal(lineOf(store, store.swimmers[0], undefined), null); // a swimmer page opened with no event picked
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
