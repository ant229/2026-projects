// The built-in question reader. It works offline, and lists any words it could not use.

import { EMPTY } from './filters.js';
import { readCourse, readEvents, readMile, readRelays, settleRelays, useCurrentEvent } from './reader/events.js';
import { readDrops, readFinishAndScoring, readLateTimes, readPortions, readTimes } from './reader/races.js';
import { correct, spelledOut, spokenTimes } from './reader/spelling.js';
import {
  readClassAndGender, readExclusions, readGrades, readHeightAndNeeds, readNames, readPlaces, readTeam,
} from './reader/swimmer.js';
import { matchEvents } from './reader/wants.js';
import { FILLER, NUMBER_WORDS } from './reader/words.js';

const REFINE = /^\s*(?:only|just|now|and|also|but|what about|how about|same|narrow|limit|make (?:it|that)|of (?:those|these|them)|which (?:of|ones)|(?:do |are |can |have )?any of (?:those|these|them)|who of|actually|then|(?:sort|rank|order)(?:ed)? (?:them )?by)\b/i;

/**
 * One question as it is being read. Each step takes the words it understands out of `left`, so the order
 * of the steps matters: a word goes to the first step that knows it.
 */
function start(question, store, previous) {
  const { text: original, corrected } = correct(spokenTimes(spelledOut(question.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-'))), store);
  const refined = Boolean(previous) && REFINE.test(original);
  const q = {
    store, original, corrected, refined, left: original.toLowerCase(), filters: structuredClone(EMPTY), unread: [],
    /** The events of the search being narrowed, when it is about one thing. */
    current: refined && previous.wants.length === 1 && !previous.wants[0].or?.length ? previous.wants[0].events : [],
    // What was read about races, before wants.js puts it together. at and end are places in `original`.
    course: 'Y', events: [], times: [], portions: [], relay: false, onRelay: null,
    drop: null, since: null, finish: null, final: null, sortBy: null,
  };
  /** Run fn on each match that has not been used yet, then mark those letters as used. fn can return false to leave them. */
  q.take = (pattern, fn) => {
    q.left = q.left.replace(pattern, (...args) => {
      const groups = args.slice(0, args.findIndex((a) => typeof a === 'number'));
      const index = args.find((a) => typeof a === 'number');
      return fn?.(...groups, index) === false ? groups[0] : '\0'.repeat(groups[0].length);
    });
  };
  return q;
}

/**
 * Read a question. Returns { filters, unread, corrected, refined, open }.
 * `unread` holds the words that matched nothing, `corrected` the misspellings as [typed, read as]. `previous` is used when the coach is narrowing a search.
 */
export function readQuestion(question, store, previous = null) {
  const q = start(question, store, previous);
  const { filters, unread, corrected, refined } = q;
  readExclusions(q);
  readSortBy(q);
  const open = readNames(q);
  if (open) return { filters, unread, corrected, refined: false, open };
  readTeam(q);
  readClassAndGender(q);
  readPlaces(q);
  readGrades(q);
  readHeightAndNeeds(q);
  readPortions(q);
  readDrops(q);
  readFinishAndScoring(q);
  readTimes(q);
  readCourse(q);
  readMile(q);
  readRelays(q);
  readEvents(q);
  settleRelays(q);
  readLateTimes(q);
  useCurrentEvent(q);
  matchEvents(q);
  readOrder(q);
  readLeftovers(q);
  return { filters: refined ? merge(previous, filters) : filters, unread, corrected, refined, open: null };
}

function readSortBy(q) {
  q.take(/\b(?:sort|rank|order)(?:ed)? (?:them )?by (?:the )?(?:highest |best |fastest |biggest |recruit(?:ing)? |time )?(gpa|score|time|drop)s?\b/g, (_, by) => { q.sortBy = by; });
}

/** How many to show, and in what order. */
function readOrder(q) {
  const { filters: f, take } = q;
  take(/\b(?:top|first|best|fastest|give me|show(?: me)?)\s+(\d{1,2})\b/g, (_, n) => { f.limit = +n; });
  take(/\btop (two|three|four|five|six|ten|twenty)\b(?! (?:events?|\d))|\b(?:(?:best|fastest) (?=\w+ (?!events?|stroke))|(?=\w+ (?:best|fastest)\b(?! events?)))(two|three|four|five|six|ten|twenty)\b/g, (_, a, b) => { f.limit = NUMBER_WORDS[a ?? b]; });
  take(/\bstrongest\b(?! (?:events?|strokes?))|\b(?:highest|best) recruit(?:ing)? scores?\b|\b(?:highest|best|top)[- ]rated\b|\b(?:overall|best overall|all-around)\b/g, () => { f.sort = 'score'; });
  take(/\b(?:highest|best) gpas?\b|\bsmartest\b/g, () => { f.sort = 'gpa'; });
  f.sort = q.sortBy ?? f.sort;
}

/** Whatever no step used is reported, unless it is a last name. */
function readLeftovers(q) {
  const { filters: f, store, unread } = q;
  const leftover = (q.left.replace(/\0+/g, ' ').match(/[a-z0-9:.'%-]+/g) ?? []).map((word) => word.replace(/^['.:-]+|['.:-]+$/g, ''))
    .filter((word) => word && !FILLER.has(word) && !FILLER.has(word.replace(/'s$/, '')));
  // A last name on its own. "Like Rutherglen" asks for something else, so it is q.left for Claude.
  const surname = leftover.length === 1 && !f.name && !f.similarTo && !/\b(?:like|similar|than)\b/.test(q.left)
    && store.swimmers.find((s) => s.last.toLowerCase() === leftover[0].replace(/'s$/, ''))?.last;
  if (surname) f.name = surname;
  else unread.push(...leftover);
}

/** Add a follow-up's filters to the ones already in place. A new time for the same event replaces the old. */
export function merge(previous, next) {
  const out = structuredClone(previous);
  for (const [key, value] of Object.entries(next)) {
    if (key === 'wants' || value === null || (key === 'needs' && !value) || (Array.isArray(value) && !value.length)) continue;
    out[key] = value;
  }
  for (const want of next.wants) {
    const key = want.events.join();
    const same = out.wants.find((w) => w.events.join() === key && !w.or.length)
      ?? out.wants.find((w) => want.events.length && !w.or.length && want.events.every((e) => w.events.includes(e))); // "only the 100"
    const choice = out.wants.findIndex((w) => [w, ...w.or].some((o) => o.events.join() === key));
    if (!same && choice >= 0) out.wants[choice] = want; // picking one side of an either-or
    else if (same) {
      const splits = [...same.splits.filter((s) => !want.splits.some((n) => n.which === s.which && n.size === s.size)), ...want.splits];
      for (const [key, value] of Object.entries(want)) if (value !== null) same[key] = value;
      same.splits = splits;
    }
    else out.wants.push(want);
  }
  return out;
}
