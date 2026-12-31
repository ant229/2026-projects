// Tidies a question before it is read: clear misspellings, and times said in words.

import { fullName } from '../format.js';
import { FILLER, STATE_NAMES } from './words.js';

// Words worth correcting when misspelled. Only long ones, so a real word is rarely mistaken for one of these.
const SPELLINGS = `freestyle freestyler freestylers backstroke backstroker backstrokers breaststroke breaststroker breaststrokers butterfly
butterflyer butterflyers medley individual uncommitted committed commitment sophomore sophomores freshman freshmen juniors seniors junior senior
swimmers swimmer sprinter sprinters distance conference fastest season engineering business economics psychology nursing biology education
except excluding california connecticut massachusetts pennsylvania maryland illinois florida georgia virginia carolina jersey`.split(/\s+/);
const REAL_WORDS = new Set(['committee', 'commuted', 'seasons', 'seasoned', 'virginian', 'floridian', 'georgian', 'breakfast', 'instance', 'distances',
  'individuals', 'commitments', 'conferences', 'sprinted', 'swimmer\'s', 'businesses', 'freestyles', 'jerseys', 'caroline', 'georgina', 'georgiana', 'accept', 'expect']);

/** Edits needed to turn one word into another, counting swapped neighbours as one. Stops at 3. */
function edits(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const grid = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    grid[i] = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      grid[i][j] = Math.min(grid[i - 1][j] + 1, grid[i][j - 1] + 1, grid[i - 1][j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) grid[i][j] = Math.min(grid[i][j], grid[i - 2][j - 2] + 1);
    }
  }
  return grid[a.length][b.length];
}
/** Fix clear misspellings. Returns the new text and a list of [typed, read as]. */
export function correct(question, store) {
  const corrected = [];
  const names = new Set([...store.swimmers.map(fullName), ...store.teams.map((t) => t.name)].join(' ').toLowerCase().split(/[\s-]+/));
  const text = question.replace(/\b(breast|back)[ -](stroke(?:rs?)?)\b/gi, '$1$2').replace(/\bbutter fly/gi, 'butterfly').replace(/\b[a-z]{5,16}\b/gi, (typed) => {
    const word = typed.toLowerCase();
    if (SPELLINGS.includes(word) || REAL_WORDS.has(word) || FILLER.has(word) || names.has(word) || word in STATE_NAMES) return typed;
    const close = SPELLINGS.map((s) => [edits(word, s), s]).filter(([n, s]) => n <= (Math.min(word.length, s.length) >= 8 ? 2 : 1)).sort((a, b) => a[0] - b[0]);
    if (!close.length || close[1]?.[0] === close[0][0]) return typed;
    corrected.push([typed, close[0][1]]);
    return close[0][1];
  });
  return { text, corrected };
}

/** "Under 2 minutes" -> "under 2:00". "Dropped 2 minutes" is an amount, not a time, so it is left alone. */
export const spokenTimes = (text) => text.replace(/(\d{2}(?:\.\d{1,2})?) ?sec(?:ond)?s?(?= (?:or|and) (?:faster|better|quicker|under|below)\b)/gi, '$1').replace(
  /(\b(?:under|sub|below|(?:faster|quicker|better|less|slower) than|over|above|break(?:s|ing)?|broken?|beats?|in|at)[ -](?:a )?)(\d{1,2})[ -]min(?:ute)?s?\b(?:(?: and)? (\d{1,2}(?:\.\d{1,2})?) sec(?:ond)?s?\b)?/gi,
  (_, before, minutes, seconds = '0') => `${before}${minutes}:${seconds.replace(/^\d(?!\d)/, '0$&')}`,
);
