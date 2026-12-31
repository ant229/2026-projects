// Ways coaches talk that once needed Claude. Each one read here is a question that costs nothing.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chips, clean } from '../app/filters.js';
import { readQuestion } from '../app/reader.js';
import { store } from './helpers.js';

const read = (question) => {
  const { filters, unread } = readQuestion(question, store);
  const kept = clean(filters, store);
  return { chips: chips(kept, store).map((c) => c.words), unread, filters: kept };
};

const UNDERSTOOD = {
  'women who go 23 low in the 50 free': ['Women', '50 free, under 23.40'],
  'women 1:02 mid in the 100 breast': ['Women', '100 breast, under 1:02.70'],
  'men 45 high in the 100 free': ['Men', '100 free, under 46.00'],
  'a sprinter who can go 20 point in the 50 free': ['50 free, under 21.00'],
  'men 1:59 high in the 200 breast': ['Men', '200 breast, under 2:00.00'],
  'a guy who is around 55 in the 100 breast': ['Men', '100 breast, 55.00 or faster'],
  'girls with a 100 breast in the 1:01 range': ['Women', '100 breast, from 1:01.00 to under 1:02.00'],
  'men in the 1:50s in the 200 fly': ['Men', '200 fly, from 1:50.00 to under 2:00.00'],
  'men in the 21s in the 50 free': ['Men', '50 free, from 21.00 to under 22.00'],
  'women under one minute in the 100 breast': ['Women', '100 breast, under 1:00.00'],
  'women who can go sub 5 in the 500': ['Women', '500 free, under 5:00.00'],
  'W 100 back < 54': ['Women', '100 back, under 54.00'],
  'men 100 free <= 45.5': ['Men', '100 free, 45.50 or faster'],
  '2027 M 100 fly sub 48': ['Men', 'Class of 2027', '100 fly, under 48.00'],
  '100 M free': ['100 free LCM'],
  'backstroke, men, 3.5+': ['Men', '100 back or 200 back', 'GPA 3.5 or higher'],
  'unsigned men in the 1650': ['Men', '1650 free', 'Uncommitted'],
  "seniors who haven't committed anywhere": ['Class of 2027', 'Uncommitted'],
  'any breaststrokers left in the class of 2027?': ['Class of 2027', '100 breast or 200 breast', 'Uncommitted'],
  'open recruits in the 200 breast': ['200 breast', 'Uncommitted'],
  'in-state recruits from Pennsylvania': ['PA'],
  'flyers from Carolina': ['NC, SC', '100 fly or 200 fly'],
  'women who would have made our A final in the 100 back': ['Women', '100 back, makes our conference A final'],
  'east coast girls': ['Women', 'MA, NJ, PA, MD, VA, NC, GA, FL'],
  'men who cut 3 seconds off their 200 free': ['Men', '200 free, dropped at least 3.00 s this season'],
  'who lost at least 5 seconds in the 500 since last season': ['500 free, dropped at least 5.00 s this season'],
  'men who went a best time this season in the 100 free': ['Men', '100 free, dropped time this season'],
  'who has gotten a lot faster in the last year?': ['any event, dropped time in the last 12 months'],
  'recruits who would be top 8 at our conference meet': ['any event, makes our conference A final'],
  'girls who swam faster this year than last year in the 100 back': ['Women', '100 back, dropped time this season'],
  'any uncommitted seniors remaining in the 200 back?': ['Class of 2027', '200 back', 'Uncommitted'],
  'conference level butterflyers': ['100 fly or 200 fly, scores at our conference meet'],
  'who could score for us right away?': ['any event, scores at our conference meet'],
  // The senior here is leaving the team. The recruit can be any age.
  'someone to replace our senior flyer': ['100 fly or 200 fly'],
};
for (const [question, expected] of Object.entries(UNDERSTOOD)) {
  test(`needs no Claude: ${question}`, () => {
    const got = read(question);
    assert.deepEqual(got.chips, expected);
    assert.deepEqual(got.unread, []);
  });
}

test('"everyone but" is never read as its opposite', () => {
  const { chips: kept, unread } = read('everyone but juniors in the 200 back');
  assert.deepEqual([kept, unread], [[], ['everyone but juniors in the 200 back']]);
});

test('a question about "them" narrows the search on the page', () => {
  const first = read('women under 1:55 in the 200 free').filters;
  for (const question of ['do any of them have a 3.8?', 'which ones have a 3.8']) {
    const { filters, unread } = readQuestion(question, store, first);
    assert.deepEqual([filters.gender, filters.gpaMin, filters.wants.length, unread], ['F', 3.8, 1, []], question);
  }
});

test('a number in words sets how many to show, and a rating sets the order', () => {
  assert.equal(read('top five boys in the 100 back').filters.limit, 5);
  assert.equal(read('the ten fastest milers').filters.limit, 10);
  assert.equal(read('the best three flyers in Ohio').filters.limit, 3);
  assert.equal(read('highest rated uncommitted men').filters.sort, 'score');
});

test('the same words in another sense are still left for Claude', () => {
  for (const [question, word] of [['local flyers', 'local'], ['left handed swimmers', 'left'], ['who lost to a teammate', 'lost'], ['replace our seniors', 'replace'],
    ['which 100 free women have two fastest events', 'two'], ['who made the biggest impact', 'impact'], ['top two events for women', 'two']]) {
    assert.ok(read(question).unread.includes(word), question);
  }
  assert.equal(read('men who dropped 3.5+ seconds in the 200 free').filters.gpaMin, null);
  assert.deepEqual(read('class of 28 high school swimmers').filters.wants, []);
});
