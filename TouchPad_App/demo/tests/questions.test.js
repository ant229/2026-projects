// Thousands of generated questions. Each is built from a known search, so its right answer never comes from the reader.
// A question may be reported as partly unread, but it must never be quietly read as a different search.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partTime, ranking } from '../app/data.js';
import { chips, clean } from '../app/filters.js';
import { clock } from '../app/format.js';
import { readQuestion } from '../app/reader.js';
import { store } from './helpers.js';
import { random } from './random.js';

const STROKES = { free: ['free', 'freestyle'], back: ['back', 'backstroke'], breast: ['breast', 'breaststroke'], fly: ['fly', 'butterfly'], im: ['IM', 'individual medley'] };
const STATES = [['TX', 'Texas'], ['OH', 'Ohio'], ['NC', 'North Carolina'], ['CA', 'California'], ['VA', 'Virginia'], ['MA', 'MA'], ['NJ', 'New Jersey']];
const ORDINALS = [null, 'first', 'second', 'third', 'fourth'];
const NOUNS = { M: ['men', 'boys', 'guys'], F: ['women', 'girls'], null: ['swimmers', 'recruits', 'kids'] };

/** One event requirement, as [what it means, how a coach says it]. */
function requirement({ pick, chance, number }) {
  const event = pick(store.events);
  const [distance, stroke, course] = event.split('-');
  const said = `${distance}${course === 'L' ? pick([' ', 'm ', ' meter ']) : pick([' ', ' ', ' yard '])}${pick(STROKES[stroke])}${course === 'L' ? pick([' long course', ' LCM']) : ''}`;
  const field = ranking(store, event, pick(['M', 'F']));
  const time = Math.round(field[Math.floor(field.length * (0.2 + number() * 0.5))].best.time / 50) * 50;
  const slower = Math.round((time * 1.03) / 100) * 100;
  const say = (cs) => (cs % 100 === 0 && chance(0.5) ? clock(cs).slice(0, -3) : clock(cs));
  const scores = event in store.program.cuts.M;
  const amount = pick([null, 1, 2, 1.5]);
  const under = pick([`under ${say(time)} in the ${said}`, `${said} under ${say(time)}`, `sub ${say(time)} ${said}`, `${said} faster than ${say(time)}`, `who go under ${say(time)} in the ${said}`]);
  const dropped = amount ? pick([`who dropped ${amount} seconds this season`, `who dropped at least ${amount} seconds this season`, `that improved by ${amount} seconds this season`])
    : pick(['who dropped time this season', 'who are improving']);
  const [means, words] = pick([
    [{}, pick([said, `in the ${said}`, `who swim the ${said}`])],
    [{ under: time }, under],
    [{ under: time + 1 }, pick([`${said} ${say(time)} or faster`, `${say(time)} or better in the ${said}`, `${say(time)} or faster ${said}`])],
    [{ atLeast: time, under: slower }, pick([`${said} between ${say(time)} and ${say(slower)}`, `between ${say(time)} and ${say(slower)} in the ${said}`, `${said} from ${say(time)} to ${say(slower)}`])],
    [{ drop: amount ?? 'any' }, `in the ${said} ${dropped}`],
    [{ under: time, drop: amount ?? 'any' }, `${under} ${dropped}`],
    [{ finish: 'strong' }, `${pick(['who close hard in the ', 'who finish strong in the '])}${said}`],
    ...(scores ? [[{ final: 'C' }, `${pick(['who would score in the ', 'who can score in the '])}${said}`]] : []),
  ]);
  return [{ event, under: null, atLeast: null, drop: null, final: null, finish: null, splits: [], ...means }, words];
}

/** One part of a race with its time, such as "second 50 under 25.5 in the 100 free". */
function splitRequirement({ pick, number }) {
  const event = pick(store.events.filter((e) => Number(e.split('-')[0]) >= 100 && e.endsWith('Y')));
  const [distance, stroke] = event.split('-');
  const size = pick([50, 100, 200].filter((d) => d < distance));
  const which = 1 + Math.floor(number() * Math.min(4, Math.floor(distance / size)));
  const last = which * size === Number(distance);
  const line = pick(ranking(store, event, pick(['M', 'F'])));
  const time = Math.round(partTime(line.best, { which, size }) / 50) * 50;
  const place = last ? pick([ORDINALS[which], 'last']) : ORDINALS[which];
  const part = `${place} ${size}`;
  const said = `${distance} ${pick(STROKES[stroke])}`;
  return [
    { event, under: null, atLeast: null, drop: null, final: null, finish: null, splits: [{ which: place === 'last' ? 'last' : which, size, under: time, atLeast: null }] },
    pick([`with a ${part} under ${clock(time)} in the ${said}`, `${said} with a ${part} under ${clock(time)}`, `who split under ${clock(time)} in the ${part} of the ${said}`, `under ${clock(time)} on the ${part} of a ${said}`]),
  ];
}

function question(dice) {
  const { pick, chance } = dice;
  const means = { gender: pick(['M', 'F', null]), grads: [], states: [], committed: null, gpaMin: null, wants: [] };
  const before = [];
  const after = [];
  if (chance(0.4)) before.push((means.committed = chance(0.3)) ? 'committed' : pick(['uncommitted', 'available']));
  if (chance(0.4)) {
    means.grads = [pick([2027, 2028, 2029, 2030])];
    if (chance(0.6)) before.push(pick([`${means.grads[0]}`, `class of ${means.grads[0]}`])); else after.push(`class of ${means.grads[0]}`);
  }
  if (chance(0.35)) { const [code, name] = pick(STATES); means.states = [code]; after.push(`from ${name}`); }
  if (chance(0.3)) {
    means.gpaMin = pick([3, 3.2, 3.5, 3.75]);
    after.push(pick([`with a ${means.gpaMin} GPA`, `GPA ${means.gpaMin} or higher`, `with at least a ${means.gpaMin} GPA`, `GPA over ${means.gpaMin}`]));
  }
  if (chance(0.85)) {
    const [first, ...more] = Array.from({ length: chance(0.3) ? 2 : 1 }, () => (chance(0.2) ? splitRequirement : requirement)(dice));
    // A drop, a final and a finish apply to the whole question, and one search covers one course.
    const plain = ([w]) => !w.drop && !w.final && !w.finish && !w.splits.length;
    const [second] = more.filter((m) => plain(m) && plain(first) && m[0].event !== first[0].event && m[0].event.at(-1) === first[0].event.at(-1));
    const both = second ? [first, second] : [first];
    means.wants = both.map(([w]) => w);
    after.splice(chance(0.6) ? 0 : after.length, 0, both.map(([, words]) => words).join(' and '));
  }
  return { means, words: `${[...before, pick(NOUNS[means.gender])].join(' ')} ${after.join(pick([' ', ', ']))}`.trim() };
}

const understood = (f) => ({
  gender: f.gender, grads: f.grads, states: f.states, committed: f.committed, gpaMin: f.gpaMin,
  wants: f.wants.map((w) => ({ event: w.events.join(), under: w.under, atLeast: w.atLeast, drop: w.drop && (w.drop.seconds ?? 'any'), final: w.final, finish: w.finish, splits: w.splits })),
});

for (const seed of [1, 2, 3, 4]) {
  test(`generated questions are read exactly as meant, set ${seed}`, () => {
    const dice = random(seed);
    for (let i = 0; i < 1000; i++) {
      const { means, words } = question(dice);
      const { filters, unread } = readQuestion(words, store);
      const read = clean(filters, store);
      assert.deepEqual(understood(read), means, `“${words}” was read as: ${chips(read, store).map((c) => c.words).join(' | ')}`);
      assert.deepEqual(unread, [], words);
    }
  });
}

test('nothing typed can stop the reader or make a filter the search refuses', () => {
  const dice = random(5);
  const scraps = ['under', '50', '100', '200', '1:50', 'free', 'fly', 'IM', 'relay', 'medley', 'leg', 'split', 'second', 'last', 'half', 'or', 'and', 'not', 'to', '-', ',', '.', '\'', '"', '(', ')', '\\', '$&',
    '%', '3.5', 'gpa', '6\'2"', 'women', 'men', 'Texas', '2027', '\'28', 'dropped', 'seconds', 'minutes', 'score', 'A final', 'similar to', 'Ivy Rutherglen', 'Rutherglen', 'é', '🏊', '\0', '<b>', '0', '9'.repeat(40), 'sort by'];
  let previous = null;
  for (let i = 0; i < 1500; i++) {
    const words = Array.from({ length: 1 + Math.floor(dice.number() * 12) }, () => dice.pick(scraps)).join(dice.pick([' ', ' ', '']));
    const { filters, unread } = readQuestion(words, store, dice.chance(0.3) ? previous : null);
    const kept = clean(filters, store);
    for (const key of ['gender', 'grads', 'states', 'committed', 'gpaMin', 'major', 'heightMin', 'heightMax']) {
      assert.deepEqual(kept[key], [...[filters[key]].flat()].length > 1 || Array.isArray(filters[key]) ? [...filters[key]].sort() : filters[key], `${key} in “${words}”`);
    }
    assert.ok(unread.every((u) => typeof u === 'string' && u.trim()), words);
    previous = kept;
  }
});
