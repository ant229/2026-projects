// The built-in question reader. It works offline, and lists any words it could not use.

import { finalFor, lapsOf, ranking } from './data.js';
import { EMPTY, partName } from './filters.js';
import { eventName, fullName, parseEvent, readClock } from './format.js';

const STATE_NAMES = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE',
  florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY',
  louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
  montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI',
  'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', 'west virginia': 'WV',
  virginia: 'VA', washington: 'WA', wisconsin: 'WI', wyoming: 'WY',
};
const REGIONS = [
  [/\bnorth ?east(?:ern)?\b/g, ['MA', 'NJ', 'PA']], [/\bmid[- ]?atlantic\b/g, ['VA', 'MD', 'PA', 'NJ']],
  [/\b(?:south ?east(?:ern)?|(?:the|down) south)\b/g, ['NC', 'GA', 'FL']], [/\bmid ?west(?:ern)?\b/g, ['OH', 'IL']],
  [/\bwest coast\b/g, ['CA']],
];
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const STROKE_WORDS = [
  ['free', 'free(?:style)?(?:rs?)?|freestylers?'], ['back', 'back(?:stroke(?:rs?)?)?'], ['breast', 'breast(?:stroke(?:rs?)?)?'],
  ['fly', '(?:butter)?fly(?:ers?)?|butterfl(?:y|ies|iers?|yers?)'], ['im', "im(?:'?ers?)?|i\\.m\\.?|individual medley|medley"],
];
const GROUPS = [
  [/\bsprint(?:ers?|ing)?\b(?: free(?:style(?:rs?)?)?)?/g, ['50-free', '100-free']],
  [/\bdistance(?: (?:free(?:style(?:rs?)?)?|swimmers?|kids?|people|events?))?\b/g, ['500-free', '1000-free', '1650-free']],
  [/\bmid(?:dle)?[- ]distance(?: free(?:style(?:rs?)?)?)?\b/g, ['200-free', '500-free']],
];
const MAJORS = [
  [/\bengineer(?:ing|s)?\b/g, 'Engineering'], [/\bbiolog(?:y|ists?)\b|\bpre-?med\b/g, 'Biology'], [/\bbusiness\b|\bfinance\b/g, 'Business'],
  [/\bcomputer science\b|\bcomp(?:uter)? ?sci\b|\bCS\b/gi, 'Computer science'], [/\becon(?:omics)?\b/g, 'Economics'], [/\bnurs(?:ing|es?)\b/g, 'Nursing'],
  [/\bpsych(?:ology)?\b/g, 'Psychology'], [/\beducation\b|\bteaching\b/g, 'Education'], [/\bpolitical science\b|\bpoli ?sci\b/g, 'Political science'],
];
// Words that carry no filter of their own. Anything else left over is reported to the coach.
const FILLER = new Set(`a an the and or but also with who whose whom which that this these those is are was were be been being am i im i'm we our us my me
you your they them their he she his her it its to of for from in on at by as into than then so if do does did done can could would should will may might
have has had having get got gets getting find show give list see search look looking want wants wanted need needs needed like me please any some all every
each both either other people person persons kid kids swimmer swimmers recruit recruits recruiting prospect prospects athlete athletes student students
best good great strong top fast faster fastest quick quickest right now currently today there here what what's whats where when how many much one ones
swim swims swimming swam gone race races racing time times event events go goes going went run runs yards yard scy short course high school hs college coach
team program interested study studying major majors majoring still only just let's lets out more most least about around already really very class grade
their under over sorted sort order rank ranked ranking first anyone someone somebody everybody everyone who's whos personal record pr pb prs bests career
make actually same narrow`.split(/\s+/));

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
function correct(question, store) {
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
const spokenTimes = (text) => text.replace(/(\d{2}(?:\.\d{1,2})?) ?sec(?:ond)?s?(?= (?:or|and) (?:faster|better|quicker|under|below)\b)/gi, '$1').replace(
  /(\b(?:under|sub|below|(?:faster|quicker|better|less|slower) than|over|above|break(?:s|ing)?|broken?|beats?|in|at)[ -](?:a )?)(\d{1,2})[ -]min(?:ute)?s?\b(?:(?: and)? (\d{1,2}(?:\.\d{1,2})?) sec(?:ond)?s?\b)?/gi,
  (_, before, minutes, seconds = '0') => `${before}${minutes}:${seconds.replace(/^\d(?!\d)/, '0$&')}`,
);

const middle = (list) => list[Math.floor(list.length / 2)];
/** A typical time for an event across men and women, or 0 when nobody has swum it. */
function typical(store, event) {
  const times = ['M', 'F'].map((g) => middle(ranking(store, event, g))?.best.time).filter(Boolean);
  return times.reduce((a, b) => a + b, 0) / (times.length || 1);
}
/** How far a time is from a target. 0 is the same time, and twice as fast counts the same as twice as slow. */
const gap = (time, target) => (target ? Math.abs(Math.log(time / target)) : Infinity);

const REFINE = /^\s*(?:only|just|now|and|also|but|what about|how about|same|narrow|limit|make (?:it|that)|of (?:those|these|them)|which of|who of|actually|then|(?:sort|rank|order)(?:ed)? (?:them )?by)\b/i;

/**
 * Read a question. Returns { filters, unread, corrected, refined, open }.
 * `unread` holds the words that matched nothing, `corrected` the misspellings as [typed, read as]. `previous` is used when the coach is narrowing a search.
 */
export function readQuestion(question, store, previous = null) {
  const today = store.asOf;
  const { text: original, corrected } = correct(spokenTimes(question.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')), store);
  let left = original.toLowerCase();
  const f = structuredClone(EMPTY);
  const unread = [];

  /** Run fn on each match that has not been used yet, then mark those letters as used. */
  const take = (pattern, fn) => {
    left = left.replace(pattern, (...args) => {
      const groups = args.slice(0, args.findIndex((a) => typeof a === 'number'));
      const index = args.find((a) => typeof a === 'number');
      return fn?.(...groups, index) === false ? groups[0] : '\0'.repeat(groups[0].length);
    });
  };
  const refined = Boolean(previous) && REFINE.test(original);
  /** The events of the search being narrowed, when it is about one thing. */
  const current = refined && previous.wants.length === 1 && !previous.wants[0].or?.length ? previous.wants[0].events : [];

  // "Not" comes before everything else, or the words after it would be read as their opposite.
  take(/\b(?:not|isn't|aren't|never) uncommitted\b/g, () => { f.committed = true; });
  take(/\b(?:un|(?:not|never|hasn't|haven't|isn't|aren't)(?: \w+ing| been| yet| already| verbally)* |non-?)committed(?: yet)?\b|\b(?:no|without an?) commitments?(?: yet)?\b|\bstill (?:available|on the market|open)\b|\bavailable\b/g, () => { f.committed = false; });
  // Nothing else can be excluded, so the whole phrase is reported instead of guessed at.
  take(/\b(?:not|no|non|never|nor|neither|except(?: for)?|excluding|exclude|without|besides|(?<!\bat )least|\w+n't|cannot|nobody|no one|none)\b(?:[^,.;?!]|\.(?=\d)|(?<=\bst)\.)*?(?=[,;?!]|(?<!\bst)\.(?!\d)|\s(?:but|who|with|whose)\b|$)/g, (whole) => { unread.push(whole.replace(/\0+/g, '…').trim()); });

  let sortBy = null;
  take(/\b(?:sort|rank|order)(?:ed)? (?:them )?by (?:the )?(?:highest |best |fastest |biggest |recruit(?:ing)? |time )?(gpa|score|time|drop)s?\b/g, (_, by) => { sortBy = by; });

  // Names first, so "Cole" or "Harper" are not mistaken for anything else.
  const names = [];
  for (const s of store.swimmers) {
    const name = fullName(s).toLowerCase();
    if (!left.includes(name)) continue;
    // Nobody can be searched for by being faster than someone else.
    take(new RegExp(`\\b(?:\\w+er than|as \\w+ as) ${name}`, 'g'), (whole) => { unread.push(whole); });
    const at = left.indexOf(name);
    if (at >= 0) { names.push([at, s]); take(name); }
  }
  take(/\0's\b/g);
  names.sort((a, b) => a[0] - b[0]);
  if (names.length > 1) {
    return { filters: f, unread, corrected, refined: false, open: `compare-${names.slice(0, 3).map(([, s]) => s.id).join('-')}` };
  }
  if (names.length) {
    const before = original.slice(0, names[0][0]);
    if (/\b(?:like|similar to|resembles?|comparable to|same as)\s*$/i.test(before)) f.similarTo = fullName(names[0][1]);
    else f.name = fullName(names[0][1]);
    take(/\b(?:similar|comparable|resembles?|same)\b/g);
  }
  for (const team of store.teams) {
    if (left.includes(team.name.toLowerCase())) { f.team = team.name; take(team.name.toLowerCase()); break; }
  }
  if (!f.team) {
    const towns = [...new Set(store.teams.map((t) => t.city))];
    const town = towns.find((t) => left.includes(t.toLowerCase()));
    if (town) { f.team = town; take(town.toLowerCase()); }
  }

  // Class year
  const senior = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 7 ? 1 : 0);
  take(/\b(?:in|during|from|since) (?:20[01]\d|202[0-6])\b/g, (whole) => { unread.push(whole); });
  const grads = (y) => { if (!f.grads.includes(y)) f.grads.push(y); };
  take(/\b(?:class(?:es)? of |grad(?:uat\w+)?(?: in| year)? )?(20[23]\d)(?:'?s)?(?: grad(?:uate)?s?\b| class\b)?/g, (whole, y) => {
    if (y < senior) unread.push(`${whole.trim()} (already out of high school)`);
    else grads(+y);
  });
  take(/'(2[6-9]|3\d)(?:'?s)?\b(?: grads?)?/g, (_, y) => grads(2000 + +y));
  take(/\bseniors?\b/g, () => grads(senior));
  take(/\bjuniors?\b/g, () => grads(senior + 1));
  take(/\bsophomores?\b/g, () => grads(senior + 2));
  take(/\b(?:freshm[ae]n|ninth graders?)\b/g, () => grads(senior + 3));
  take(/\bunderclass(?:m[ae]n)?\b/g, () => { grads(senior + 2); grads(senior + 3); });

  take(/\b(?:wom[ae]n|girls?|females?|ladies)(?:'?s)?\b/g, () => { f.gender = 'F'; });
  take(/\b(?:m[ae]n|boys?|males?|guys?)(?:'?s)?\b/g, () => { f.gender = f.gender ? null : 'M'; });

  const states = (codes) => { f.states = [...new Set([...f.states, ...codes])]; };
  for (const [pattern, codes] of REGIONS) take(pattern, () => states(codes));
  for (const name of Object.keys(STATE_NAMES).sort((a, b) => b.length - a.length)) {
    take(new RegExp(`\\b${name}\\b`, 'g'), () => states([STATE_NAMES[name]]));
  }
  // In a question typed in capitals, IN, OR and ME are words and not Indiana, Oregon and Maine.
  const shouted = !/[a-z]/.test(original);
  for (const match of original.matchAll(/\b[A-Z]{2}\b/g)) {
    if (match[0] !== 'IM' && !(shouted && FILLER.has(match[0].toLowerCase())) && Object.values(STATE_NAMES).includes(match[0]) && !left.slice(match.index, match.index + 2).includes('\0')) {
      states([match[0]]);
      left = `${left.slice(0, match.index)}\0\0${left.slice(match.index + 2)}`;
    }
  }

  take(/\b(?:already |verbally )?committed\b/g, () => { f.committed = true; });

  // There is no filter for a highest GPA.
  const most = '(?:under|below|less than|lower than|worse than|at most|up to|maximum|max)';
  const lower = '(?:(?:or|and) (?:lower|below|under|less|worse)|max(?:imum)?|tops|at most)';
  for (const pattern of [`${most}(?: an?| of)? [0-4](?:\\.\\d{1,2})? (?:gpas?|grade point)`, `gpas?(?: is| of| that's)? ${most}(?: an?)? [0-4](?:\\.\\d{1,2})?`,
    `[0-4](?:\\.\\d{1,2})? ${lower} gpas?`, `[0-4](?:\\.\\d{1,2})? gpas? ${lower}`, `gpas?(?: of)? [0-4](?:\\.\\d{1,2})? ${lower}`]) {
    take(new RegExp(`\\b${pattern}\\b(?!:)`, 'g'), (whole) => { unread.push(whole); }); // not "GPA under 1:55"
  }
  const gpa = (whole, a) => {
    if (a > 4) unread.push(`${whole.trim()} (GPAs here go up to 4.0)`);
    else f.gpaMin = Number(a);
  };
  take(/\bgpas?(?: (?:of|is|that's))?(?: (?:at least|above|over|higher than|better than|greater than|minimum))?\s*(?:of )?([0-4]\.\d{1,2}|[34])\b(?!:)\+?(?: or (?:higher|better|above|up))?/g, gpa);
  take(/(?:\b(?:at least|above|over|higher than|better than|minimum)(?: an?)?\s+)?(?:\b)([0-4]\.\d{1,2}|[34])\+?(?: or (?:higher|better|above))?\s*(?:minimum )?gpas?\b(?: (?:or|and) (?:higher|better|above|up))?/g, gpa);
  take(/\b(?:strong|good|high|great) (?:students?|grades|academics|gpas?)\b/g, () => { f.gpaMin = 3.7; });
  // "A 4.0 student", "girls with a 3.9": too small to be a time.
  take(/\b(?:an?|with) ([2-4]\.\d{1,2})\+?(?: students?\b)?(?![\d:%])(?!\s*(?:%|percent|s\b|sec))/g, gpa);
  for (const [pattern, major] of MAJORS) take(pattern, () => { f.major = major; });
  take(/\bundecided\b/g, () => { f.major = 'Undecided'; });

  const cm = (feet, inches) => Math.round((feet * 12 + Number(inches || 0)) * 2.54);
  take(/(\bunder |\bshorter than |\bat most )?\b([4-7])(?:'|\s*(?:ft|feet|foot)\b)\s*(\d{1,2})?(?:"|''|\s*in(?:ches)?\b)?(?: (?:or|and) (?:taller|over|up|above))?(?:\s*tall\b)?/g, (_, shorter, feet, inches) => {
    f[shorter ? 'heightMax' : 'heightMin'] = cm(feet, inches);
  });
  take(/\b(under |shorter than |at most )?(1[2-9]\d|2[0-2]\d) ?(?:cm|centimet(?:er|re)s?)\b(?: (?:(?:or|and) (?:taller|over|up|above)|tall))?/g, (_, shorter, size) => {
    f[shorter ? 'heightMax' : 'heightMin'] = Number(size);
  });
  take(/\b(?:taller than|at least|over|above|tall(?:er)?)(?=\s*\0)/g, (_, at) => (f.heightMin === null ? false : undefined));
  take(/\btall\b/g, () => { f.heightMin ??= 185; });

  take(/\b(?:best|main|strongest|favou?rite) (?:event|stroke)\b/g, (whole) => { unread.push(whole); });

  // What the coach's own program needs
  take(/\b(?:fills?|covers?|fix|address|fits?|match|meets?|help (?:with|fill))?\s*(?:our|my|the|a|team|program)?\s*(?:team |program |roster )?(?:gaps?|holes?|needs|weak(?:nesse?s?| spots?| events?))\b/g, () => { f.needs = true; });

  // Parts of a race: "second 50", "last 100", "back half under 1:00", "breast leg of the 200 IM"
  const portions = [];
  const addPortion = (which, size, at, length) => portions.push({ which, size, at, end: at + length });
  const strokeWord = STROKE_WORDS.map(([, words]) => words).join('|');
  const imLegs = ['fly', 'back', 'breast', 'free'];
  const imLeg = (whole, word, at) => addPortion(imLegs.findIndex((s) => new RegExp(`^(?:${STROKE_WORDS.find(([k]) => k === s)[1]})$`).test(word)) + 1, 'im leg', at, whole.length);
  const legWord = STROKE_WORDS.filter(([s]) => s !== 'im').map(([, words]) => words).join('|');
  take(new RegExp(`\\b(${legWord})(?: (?:leg|split|portion|part)s?)?(?= (?:(?:under|sub|below|faster than) [\\d:.]+ )?(?:of|in|on|during) (?:(?:the|a|an|their|her|his) )?(?:[24]00 )?(?:im|individual medley)\\b)`, 'g'), imLeg);
  take(new RegExp(`(?<=\\b(?:[24]00 )?im )(${legWord}) (?:leg|split)s?\\b`, 'g'), imLeg);
  // "200 IM under 2:00 with a breast leg under 34"
  if (/\b[24]00 (?:im|individual medley)\b/.test(left) && !/\brelay/.test(left)) take(new RegExp(`(?<!\\d )\\b(${legWord}) (?:leg|split)s?\\b`, 'g'), imLeg);
  const nth = { first: 1, '1st': 1, opening: 1, front: 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5, sixth: 6, '6th': 6, seventh: 7, '7th': 7, eighth: 8, '8th': 8, ninth: 9, '9th': 9, tenth: 10, '10th': 10, last: 'last', final: 'last', closing: 'last', back: 'last' };
  // One part cannot be compared with another.
  const than = '(?:\\d+(?:\\.\\d+)? (?:sec(?:ond)?s?) )?(?:faster|quicker|slower|better|lower) than|as (?:fast|quick) as';
  take(new RegExp(`\\b(?:${than}) (?:(?:the|their|her|his|its) )?(?:${Object.keys(nth).join('|')})\\b(?: (?:half|one|\\d{2,3}s?))?`, 'g'), (whole) => { unread.push(whole); });
  take(new RegExp(`\\b(?<!\\d ?(?:(?:yards?|y|m|met(?:er|re)s?) )?(?=back))(${Object.keys(nth).join('|')}) (\\d{2,3})(?:s\\b|\\b)(?: ?(?:yards?|yds?|meters?|m|y)\\b)?(?: splits?\\b)?(?!\\s*(?:${strokeWord}|months?|weeks?|days?|years?|swimmers?|recruits?|names?|results?|people|kids|athletes|wom[ae]n|m[ae]n|girls?|boys?|\\0)(?:\\b|\\0))`, 'g'), (whole, word, size, at) => {
    if (size % 50) { unread.push(`${whole.trim()} (splits are recorded every 50)`); return undefined; }
    return addPortion(nth[word], +size, at, whole.length);
  });
  const half = '(front|first|back|second|last) half';
  const addHalf = (whole, word, at) => addPortion(/front|first/.test(word) ? 1 : 2, 'half', at, whole.length);
  take(new RegExp(`\\b${half}(?: splits?| times?)?(?=(?: (?:is|was|of|in))? (?:under|sub|below|faster than|between|slower than|over|above|at least|\\d)| (?:of|in) (?:the|a|their|her|his) \\d{2,4} [a-z]+ (?:(?:is|was|in|at) )?(?:under|sub|below|faster than|in|\\d))`, 'g'), addHalf);
  take(new RegExp(`(?<=(?:\\d (?:in|on|for|over) (?:the|their|her|his|a)|fastest|quickest) )${half}(?: splits?)?\\b`, 'g'), addHalf);
  let home = false; // "out under 25 and back under 27"
  take(/(?<=\bout (?:in|under|sub|faster than) [\d:.]+,?(?: and|,)? )(?:(?:come|comes|came|coming) )?(?:back|home)(?= (?:in|under|sub|faster than) [\d:])/g, (whole, at) => {
    home = true;
    addPortion(2, 'half', at, whole.length);
  });
  if (home) take(/\b(?:(?:go(?:es|ing)?|went|gone|be|is|are) )?out(?= (?:in|under|sub|faster than) [\d:])/g, (whole, at) => addPortion(1, 'half', at, whole.length));
  take(/\b(?:go(?:es|ing)?|went|gone|be|is|are) out(?= (?:in|under|sub|faster than) [\d:])/g, (whole, at) => addPortion(1, 'half', at, whole.length));
  take(/\b(?:come|comes|coming|came) (?:home|back)(?= (?:in|under|sub|faster than) [\d:])/g, (whole, at) => addPortion(2, 'half', at, whole.length));

  // Drops are known for whole races only.
  const gained = '(?:drop(?:s|ped|ping)?|cut(?:s|ting)?|improv(?:ed|es?|ing)|shaved|taken off|took off)';
  take(new RegExp(`\\b${gained}(?: (?:by|off|times?|more than|at least|over|or more|the most|a lot|\\d+(?:\\.\\d+)?(?: ?(?:sec(?:ond)?s?|s|%|percent))?))*(?: (?:in|on|off|over|from|during))?(?: (?:the|their|her|his|a))? (?=\\0)`, 'g'), (whole, at) => {
    const part = portions.find((p) => p.at === at + whole.length);
    if (!part) return false;
    unread.push(`${original.slice(at, part.end)} (drops are only known for whole races)`);
  });

  // Drops, finishing speed and scoring all attach to an event later
  let drop = null;
  const dropSize = (text) => {
    const m = /(\d+(?:\.\d+)?|\.\d+)\s*(%|percent|min|sec\w*|s\b)?/.exec(text);
    if (!m) return {};
    return /^(%|percent)$/.test(m[2] ?? '') ? { percent: +m[1] } : { seconds: +m[1] * (m[2]?.startsWith('min') ? 60 : 1) };
  };
  let since = null;
  take(/\b(?:(?:in|over|during) )?(?:this|the current) (?:season|year)\b|\bso far\b|\brecently\b|\blately\b|\bsince (?:last (?:season|summer|year)|september)\b/g, () => { since = 'season'; });
  take(/\b(?:in |over |during |within )?(?:the )?(?:last|past) (?:12 months|year|twelve months)\b|\byear over year\b/g, () => { since = 'year'; });
  take(/\b(?:over|during|across|in) (?:their|the) (?:whole )?careers?\b|\ball[- ]time\b/g, () => { since = 'career'; });
  take(/\b(?:have |has |who |are |is )?(?:drop(?:s|ped|ping)?|cut(?:ting)?|improv(?:ed|es?|ing)|shaved|taken off)(?: (?:by|their times?|times?|off))?(?: (?:more than|at least|over|by))?\s*((?:\d+(?:\.\d+)?|\.\d+)\s*(?:%|percent\b|min(?:ute)?s?\b|sec(?:ond)?s?\b|s\b)?)(?: or more)?/g, (whole, size) => {
    if (/^(?:[5-9]\d|\d{3,})$/.test(size.trim())) return false; // "biggest drop 100 free": a distance, not 100 seconds
    drop = dropSize(size);
    return undefined;
  });
  take(/\b(?:(?:the )?(?:biggest|largest|best|most|big|huge|fast|quickly|rapidly|really|a lot of|lots of) )?(?:time[- ]?)?(?:drop(?:s|ped|pers?|ping)?|improv(?:ed|ing|es?|ements?|ers?))(?: (?:the )?(?:most|quickly|rapidly|fast|a lot|(?:their )?times?))?(?: time)?\b/g, () => { drop ??= {}; });
  take(/\b(?:getting faster|on the rise|trending(?: up)?|breakout|breaking out|late bloomers?|momentum)\b/g, () => { drop ??= {}; });
  if (drop) f.sort = 'drop';

  let finish = null;
  take(/\b(?:(?:strong|great|good|fast|best) )?(?:back[- ]half(?:ers?)?|negative[- ]split(?:s|ters?|ting)?|clos(?:es?|ers?|ing)(?: (?:hard|well|strong|fast|speed))?|finish(?:es|ers?|ing)?(?: (?:hard|well|strong|fast|speed))?|come home (?:fast|strong|hard))\b/g, () => { finish = 'strong'; });
  take(/\b(?:go(?:es)? out (?:fast|hard)|front[- ]half(?:ers?)?|(?:fast|quick) starts?(?:ers?)?|early speed)\b/g, () => { finish = 'fast start'; });

  take(/\b(?:at least |score in |swim )*(\d|one|two|three|four|five|six)(?: or more|\+)? (?:events? (?:that |they |who )?(?:would |could |can )?(?:score|scoring)\w*(?: in)?|scoring events?|conference(?:[- ]level)? events?)(?: (?:at|in) (?:our |the )?(?:conference|conf)(?: meet| championships?)?)?/g, (_, n) => { f.scoringEvents = NUMBER_WORDS[n] ?? +n; });
  take(/\b(?:would |could |can )?scor(?:e|es|ing) in (?:at least )?(\d|one|two|three|four|five|six)(?: or more|\+)? events?(?: (?:at|in) (?:our |the )?(?:conference|conf)(?: meet| championships?)?)?/g, (_, n) => { f.scoringEvents = NUMBER_WORDS[n] ?? +n; });
  take(/\b(?:versatile|versatility|multi-?event)\b/g, () => { f.scoringEvents ??= 3; });
  let final = null;
  take(/\b(?:(?:would|could|can|will|to) )?(?:(?:make|reach|qualify for|get into|in) )?(?:an? |the |our |conference )*([abc])[- ]finals?\b(?: (?:times?|at|in|our|the|conference|championships?|meet)\b)*/g, (_, x) => { final = x.toUpperCase(); });
  take(/\b(?:(?:would|could|can|will|to) )?(?:scor(?:e|es|ing|ers?)|(?:make|reach) (?:a |the )?finals?)\b(?: (?:points|for us|at|in|our|the|conference|conf|championships?|meet)\b)*/g, () => { final ??= 'C'; });
  if (final) take(/\b(?:at|in) (?:our |the |a )?(?:conference|conf|championships?)(?: (?:meet|championships?))?\b/g);

  // Times that follow "under" and the like come first: in "100 free under 50 or 200 free", 50 is a time.
  const times = [];
  const T = '(\\d{1,2}:\\d{2}(?:\\.\\d{1,2})?|\\d{2}(?:\\.\\d{1,2})?)';
  const addTime = (limits, whole, at) => {
    if (Object.values(limits).some((v) => v === null)) return false;
    times.push({ ...limits, at, end: at + whole.length });
  };
  const improvement = (whole) => { unread.push(`${whole} (drops can be searched by size, such as "dropped 5 seconds")`); };
  take(new RegExp(`\\b(between|from)\\s+${T}\\s*(?:and|&|to|-)\\s*${T}`, 'g'), (whole, word, a, b, at) => {
    const [low, high] = [readClock(a), readClock(b)].sort((x, y) => x - y);
    // "From 1:45 to 1:40" is one swimmer's improvement, not a range.
    if (word === 'from' && low !== readClock(a)) return improvement(whole);
    return addTime({ atLeast: low, under: high }, whole, at);
  });
  // "200 fly 1:48-1:52". A colon or point is needed, so "200-400" stays two distances.
  take(new RegExp(`(?<![:.\\d])(?=\\d+[:.]|\\d+\\s*(?:to|-)\\s*\\d+[:.])${T}\\s*(?:to|-)\\s*${T}(?![\\d:%])`, 'g'), (whole, a, b, at) => {
    const [low, high] = [readClock(a), readClock(b)].sort((x, y) => x - y);
    if (low !== readClock(a) && /\b(?:went|gone|go(?:es|ing)?|swam|swum|swims?|dropp?(?:ed|ing|s)?|improved|cut)(?: \w+)?\s+$/i.test(original.slice(0, at))) return improvement(whole);
    return addTime({ atLeast: low, under: high }, whole, at);
  });
  take(new RegExp(`\\b${T}\\s*(?:or|and)\\s+(?:(?:faster|better|quicker)\\b|(?:under|below)\\b(?!\\s+\\d))`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));
  take(new RegExp(`\\b(?:slower than|over|above|at least)\\s+(?:a\\s+)?${T}(?![\\d:%])`, 'g'), (whole, a, at) => addTime({ atLeast: readClock(a) }, whole, at));
  take(new RegExp(`\\b(?:is |are |go(?:es)? |been |swims? |times? )*(?:under|sub|below|faster than|quicker than|better than|broken|broke|breaks?|beats?|less than)[\\s-]*(?:a\\s+|of\\s+)?${T}(?![\\d:%])`, 'g'), (whole, a, at) => addTime({ under: readClock(a) }, whole, at));
  const anyStroke = STROKE_WORDS.map(([, words]) => words).join('|');
  take(new RegExp(`(?<=\\b(?:${anyStroke}) )(?:in|at|of)\\s+(\\d{2}(?:\\.\\d{1,2})?)(?=\\s*(?:,|and|or)\\s)`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));

  take(new RegExp(`(?<=\\b(?:${legWord})(?: (?:leg|split))? )(?:in|at)\\s+${T}(?=\\s+(?:on|in|of|from) [^,;]{0,20}\\brelay)`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));

  // "29.5 in their second 50", "second 50 in 29.5"
  if (portions.length) {
    take(new RegExp(`(?<![:.\\d])${T}(?=\\s+(?:(?:in|on|for|over)\\s+)?(?:(?:the|their|her|his|a)\\s+)?\\0)`, 'g'), (whole, a, at) =>
      (portions.some((p) => /^\s+(?:(?:in|on|for|over)\s+)?(?:(?:the|their|her|his|a)\s+)?$/i.test(original.slice(at + whole.length, p.at)))
        ? addTime({ under: readClock(a) + 1 }, whole, at) : false));
    take(new RegExp(`(?<=\\0\\s+(?:in|of|at|is|was)\\s+(?:an?\\s+)?)${T}(?![\\d:%])`, 'g'), (whole, a, at) =>
      (portions.some((p) => /^\s+(?:in|of|at|is|was)\s+(?:an?\s+)?$/i.test(original.slice(p.end, at)))
        ? addTime({ under: readClock(a) + 1 }, whole, at) : false));
  }

  // "Split 20.5 on the relay". A bare 50 after "swim" is a distance.
  take(new RegExp(`(?<=\\b(?:splits?|go(?:es)?|went|swims?|swam) (?:an? )?)${T}(?![\\d:%])(?= (?:in|on|for|or)\\b)`, 'g'), (whole, a, at) => (a === '50' ? false : addTime({ under: readClock(a) + 1 }, whole, at)));

  take(/(?<=\0 ?)sec(?:ond)?s?\b/g); // "under 45 seconds"

  // Events and times, linked by position in the sentence
  let course = 'Y';
  take(/\blong course(?: met(?:er|re)s?)?\b|\blcm\b/g, () => { course = 'L'; });
  // College swimming is in yards, so a coach who says meters means long course.
  if (new RegExp(`\\d ?(?:m|met(?:er|re)s?) (?:${strokeWord})\\b`).test(left)) course = 'L';
  take(/\bshort course(?: yards)?\b|\bscy\b/g, (whole) => {
    if (course === 'L') unread.push(`${whole} (one search covers yards or long course, not both)`);
  });
  const events = [];
  const addEvent = (list, at, length, note = {}) => events.push({ events: list, at, end: at + length, ...note });
  const distances = { Y: ['50', '100', '200', '400', '500', '1000', '1650'], L: ['50', '100', '200', '400', '800', '1500'] };
  take(/\b(?:the )?mile(?:rs?)?\b/g, (whole, at) => addEvent([course === 'Y' ? '1650-free' : '1500-free'], at, whole.length));
  // A relay question is about one swimmer's part of it: the 200 free relay is a 50 free leg.
  let relay = false;
  const addLegs = (list, whole, at, note) => {
    const legs = list.filter((e) => store.legEvents.includes(`${e}-leg-${course}`)).map((e) => `${e}-leg`);
    relay = true;
    if (legs.length) addEvent(legs, at, whole.length, note);
    else unread.push(whole.trim());
  };
  let anchor = false; // the last leg of a medley relay is free
  if (/\bmedley relay/.test(left)) take(/\banchor(?:s|ed|ing)?\b/g, () => { anchor = true; });
  const medleyLegs = (total, word) => {
    const stroke = anchor ? 'free' : word && imLegs.find((s) => new RegExp(`^(?:${STROKE_WORDS.find(([k]) => k === s)[1]})$`).test(word));
    return (total ? [total / 4] : [50, 100]).flatMap((d) => (stroke ? [stroke] : imLegs).map((s) => `${d}-${s}`));
  };
  take(new RegExp(`(?<![:.\\d])\\b(?:(50|100) )?(${legWord})(?: (?:leg|split)s?)?[\\s\\0]+(?:of|on|in|for) (?:(?:the|a|an|their|our) )?(?:(200|400) )?medley relays?\\b`, 'g'), (whole, own, word, total, at) => addLegs(medleyLegs(+total || own * 4, word), whole, at, { relay: 'medley' }));
  take(new RegExp(`\\b(?:(200|400) )?medley relays?(?: (?:(${legWord}) )?(?:leg|split)s?)?\\b`, 'g'), (whole, total, word, at) => addLegs(medleyLegs(+total, word), whole, at, { relay: 'medley', anyLeg: !word && !anchor }));
  take(/\b(200|400|800) free(?:style)? relays?(?: (?:leg|split)s?)?\b/g, (whole, total, at) => addLegs([`${total / 4}-free`], whole, at, { relay: 'free' }));
  take(new RegExp(`\\b(50|100|200) (${legWord}) relay(?: (?:leg|split)s?)?\\b`, 'g'), (whole, d, word, at) => addLegs([`${d}-${imLegs.find((s) => new RegExp(`^(?:${STROKE_WORDS.find(([k]) => k === s)[1]})$`).test(word))}`], whole, at));
  let onRelay = null;
  take(/\b(?:(?:on|in|from|during) (?:a |the |their |any )?)?relays?(?: (?:leg|split)s?)?\b/g, (whole) => { onRelay = whole.trim(); });
  for (const [stroke, words] of STROKE_WORDS) {
    // "100 fly", "100 and 200 fly", "100/200 fly"
    take(new RegExp(`(?<![:.\\d])(\\d{2,4}(?:(?:\\s*(?:,|/|and|or|&|\\+)\\s*|\\s+)\\d{2,4})*)\\s*(?:yards? |met(?:er|re)s? |m |y )?(?:${words})\\b`, 'g'), (whole, list, at) => {
      const wanted = list.match(/\d+/g).filter((d) => !distances[course].includes(d) || !store.events.includes(`${d}-${stroke}-${course}`));
      if (wanted.length) unread.push(whole.trim());
      const known = list.match(/\d+/g).filter((d) => !wanted.includes(d)).map((d) => `${d}-${stroke}`);
      if (known.length) addEvent(known, at, whole.length);
    });
  }
  for (const [pattern, list] of [GROUPS[2], GROUPS[0], GROUPS[1]]) take(pattern, (whole, at) => addEvent(list.filter((e) => store.events.includes(`${e}-${course}`)), at, whole.length));
  // These two distances exist only in freestyle.
  take(/\b(?:the )?(500|1000|1650|800|1500)\b(?!\s*(?:%|sec))/g, (whole, d, at) => {
    if (!store.events.includes(`${d}-free-${course}`)) return false;
    addEvent([`${d}-free`], at, whole.length);
  });
  for (const [stroke, words] of STROKE_WORDS) {
    take(new RegExp(`\\b(?:${words})\\b`, 'g'), (whole, at) => {
      const every = store.events.filter((e) => parseEvent(e).stroke === stroke && e.endsWith(course) && parseEvent(e).distance >= (stroke === 'im' ? 200 : stroke === 'free' && course === 'Y' ? 50 : 100));
      addEvent(every.map((e) => e.slice(0, -2)), at, whole.length, { anyDistance: stroke });
    });
  }
  // "Under 21 in the 50 and under 46 in the 100" is freestyle; "backstrokers under 50 in the 100" is not.
  const only = events.filter((e) => e.anyDistance);
  take(/\bthe (50|100|200)\b/g, (whole, d, at) => {
    const shown = events.length ? [] : current.filter((e) => e.startsWith(`${d}-`) && e.endsWith(`-${course}`));
    const stroke = only.length === 1 ? only[0].anyDistance : shown.length === 1 ? parseEvent(shown[0]).stroke : 'free';
    if (!store.events.includes(`${d}-${stroke}-${course}`)) return false;
    addEvent([`${d}-${stroke}`], at, whole.length);
    if (only.length === 1 && events.includes(only[0])) events.splice(events.indexOf(only[0]), 1);
    return undefined;
  });
  if (onRelay) {
    const canBe = (e) => store.legEvents.includes(`${e}-leg-${course}`);
    for (const e of events) if (imLegs.includes(e.anyDistance)) e.events = [...new Set([`50-${e.anyDistance}`, ...e.events])];
    const changed = events.filter((e) => !e.events[0].endsWith('-leg') && e.events.some(canBe));
    for (const e of changed) e.events = e.events.filter(canBe).map((x) => `${x}-leg`);
    if (changed.length) relay = true;
    else if (!relay) unread.push(onRelay);
  }
  if (relay || portions.length) take(/\bsplit(?:s|ting)?\b/g);
  if (relay) take(/\blegs?\b/g);
  // "Breaststrokers for our medley relay" means that stroke's leg.
  const named = events.filter((e) => imLegs.includes(e.anyDistance));
  if (named.length) {
    for (const e of events.filter((x) => x.anyLeg)) {
      e.events = e.events.filter((leg) => named.some((n) => leg.includes(`-${n.anyDistance}-`)));
      for (const n of named) if (events.includes(n)) events.splice(events.indexOf(n), 1);
    }
  }
  events.sort((a, b) => a.at - b.at);
  take(new RegExp(`\\b(?:at|of|a|in|around|about)?\\s*(\\d{1,2}:\\d{2}(?:\\.\\d{1,2})?)(?:\\s*(?:or so|ish))?`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));
  // "100 free 45.5" and "100 fly 55-57": straight after an event, where a point or a range tells them from a distance.
  const afterEvent = (at) => events.some((e) => e.end === at - 1);
  take(/(?<=\0 )(\d{2}) ?(?:to|-) ?(\d{2})(?![\d:.%])/g, (whole, a, b, at) => {
    const [low, high] = [readClock(a), readClock(b)].sort((x, y) => x - y);
    return afterEvent(at) ? addTime({ atLeast: low, under: high }, whole, at) : false;
  });
  take(/(?<=\0 )(\d{2}\.\d{1,2})(?![\d:%])/g, (whole, a, at) => (afterEvent(at) ? addTime({ under: readClock(a) + 1 }, whole, at) : false));
  times.sort((a, b) => a.at - b.at);

  // "Only under 32 in the second 50", "make it under 1:50" and "which of them dropped time" are about the event already on the page.
  if (!events.length && current.length && (portions.length || times.length || drop || finish || final)) {
    course = current[0].slice(-1);
    addEvent(current.map((e) => e.slice(0, -2)), 0, 0);
  }

  // from and to cover the event and its time; or holds other ways to meet the same requirement.
  const wants = events.map((e) => ({ ...e, from: e.at, to: e.end, under: null, atLeast: null, bound: false, splits: [], or: [] }));
  const linked = (pattern, from, to) => from <= to && pattern.test(original.slice(from, to));
  for (const p of portions) {
    // Its own time is right before or after it: "under 29.5 in the second 50", "second 50 under 29.5".
    const own = times.find((t) => linked(/^\s*(?:split|time)?\s*(?:(?:is|was|of|in|at)\s*)?$/i, p.end, t.at))
      ?? times.find((t) => linked(/^\s*(?:(?:in|on|for|over|during)\s+)?(?:(?:the|their|her|his|a)\s+)?$/i, t.end, p.at));
    if (own) {
      times.splice(times.indexOf(own), 1);
      Object.assign(p, { under: own.under ?? null, atLeast: own.atLeast ?? null, from: Math.min(p.at, own.at), to: Math.max(p.end, own.end) });
    } else Object.assign(p, { under: null, atLeast: null, from: p.at, to: p.end });
  }
  portions.sort((x, y) => x.at - y.at);
  /** The time stated straight after an event, if any. */
  const timeAfter = (w) => times.find((t) => linked(/^\s*(?:(?:in|at|of|is|was)\s*)?$/i, w.end, t.at));
  /** Whether a time looks like this part of the race rather than the whole race. */
  const isPartTime = (time, list, p) => {
    const value = time.under ?? time.atLeast;
    const closest = (target) => Math.min(...list.map((e) => `${e}-${course}`).filter((e) => lapsOf(e, p)).map((e) => gap(value, target(e))));
    return closest((e) => { const [from, to] = lapsOf(e, p); return (typical(store, e) * (to - from) * 50) / parseEvent(e).distance; }) < closest((e) => typical(store, e));
  };
  const OR = /^\s*,?\s*(?:or|\/)\s*(?:(?:in|on|of) )?(?:(?:the|their|her|his|an?) )?$/i;
  const AND = /^\s*,?\s*(?:and|&)\s*(?:in )?(?:the )?$/i;
  /** "Second 50 of the 100 free or 200 free": one split, either event. An event with a race time of its own stays a separate choice. */
  const shareSplit = (want, p, after) => {
    for (;;) {
      const i = wants.indexOf(want);
      const other = wants[after ? i + 1 : i - 1];
      const [a, b] = after ? [want, other] : [other, want];
      if (!other || other.bound || (a.bound && !after) || !linked(OR, a.end, b.at) || a.events[0].endsWith('-leg') !== b.events[0].endsWith('-leg')) return;
      const time = after && timeAfter(other);
      if (time && !isPartTime(time, other.events, p)) return;
      Object.assign(want, { events: [...new Set([...a.events, ...b.events])], at: a.at, end: b.end, from: Math.min(a.from, b.from), to: Math.max(a.to, b.to) });
      wants.splice(wants.indexOf(other), 1);
    }
  };
  for (const p of portions) {
    const next = wants.find((w) => w.at >= p.to);
    const near = next && linked(/^\s*(?:splits?\s*)?(?:(?:of|in|on|for|from|during)\s+)?(?:(?:the|their|her|his|an?)\s+)?$/i, p.to, next.at);
    const want = near ? next : wants.filter((w) => w.end <= p.from).at(-1) ?? next;
    const what = original.slice(p.from, p.to).trim();
    if (want) shareSplit(want, p, Boolean(near));
    if (near && p.under === null && p.atLeast === null) {
      // "Second 50 of the 100 free and 100 fly under 26"
      const also = wants[wants.indexOf(want) + 1];
      const time = also && !also.bound && linked(AND, want.end, also.at) && timeAfter(also);
      if (time && isPartTime(time, also.events, p)) {
        times.splice(times.indexOf(time), 1);
        Object.assign(p, { under: time.under ?? null, atLeast: time.atLeast ?? null });
      }
    }
    if (!want) { unread.push(`${what} (which event?)`); continue; }
    if (!want.events.some((e) => lapsOf(`${e}-${course}`, p))) {
      unread.push(`${what} (that event has no ${partName(p)})`);
      want.impossible = true;
      continue;
    }
    want.splits.push({ which: p.which, size: p.size, under: p.under, atLeast: p.atLeast });
    Object.assign(want, { bound: true, from: Math.min(want.from, p.from), to: Math.max(want.to, p.to) });
  }
  for (const [i, want] of wants.entries()) {
    // "Second 50 under 25 in the 100 free and 200 free" asks for the split in both.
    const last = wants[i - 1];
    const both = last?.splits.length && !want.bound && !timeAfter(want) && last.to === last.end
      && last.splits.every((p) => p.under || p.atLeast) && linked(AND, last.end, want.at)
      && want.events.some((e) => last.splits.every((p) => lapsOf(`${e}-${course}`, p)));
    if (both) Object.assign(want, { bound: true, splits: structuredClone(last.splits) });
  }
  for (const time of times) {
    const next = wants.find((w) => w.at >= time.end);
    const before = wants.filter((w) => w.end <= time.at + 1).at(-1);
    const link = next && original.slice(time.end, next.at);
    const nextIsClose = next && next.under === null && next.atLeast === null && /^\s*(?:(?:in|for|on) )?(?:the |a |her |his |their )?\s*$/i.test(link);
    const inside = wants.find((w) => w.at <= time.at && w.end >= time.end); // "breast leg under 27 on the medley relay"
    // "100 free under 48 50 free under 21": the 50 has a time of its own, so 48 belongs to the 100.
    const beforeNeedsIt = before && before.under === null && before.atLeast === null && timeAfter(before) === time && next && timeAfter(next);
    const want = inside ?? (nextIsClose && !beforeNeedsIt ? next : before ?? next);
    const what = original.slice(time.at, time.end).trim();
    if (!want) { unread.push(`${what} (which event?)`); continue; }
    if (want.events[0].endsWith('-leg')) {
      const value = time.under ?? time.atLeast;
      const legs = want.events.map((e) => typical(store, `${e}-${course}`));
      if (Math.min(...legs.map((leg) => gap(value, 4 * leg))) < Math.min(...legs.map((leg) => gap(value, leg)))) {
        unread.push(`${original.slice(want.at, want.end).trim()} ${what} (only each swimmer's own leg can be searched, not the team's time)`);
        want.impossible = true;
        continue;
      }
    }
    // "Second 50 of a 100 breast, women under 33": 33 is far too fast for the race, so it belongs to the split.
    if (want.splits.length && isPartTime(time, want.events, want.splits.at(-1))) {
      const split = want.splits.find((s) => s.under === null && s.atLeast === null);
      if (!split) { unread.push(`${what} (which part of the race?)`); continue; }
      Object.assign(split, { under: time.under ?? null, atLeast: time.atLeast ?? null });
      Object.assign(want, { from: Math.min(want.from, time.at), to: Math.max(want.to, time.end) });
      continue;
    }
    // World-class times are about three quarters of a typical one here, so anything faster was meant for something else.
    const quickest = Math.min(...want.events.map((e) => typical(store, `${e}-${course}`)).filter(Boolean));
    if (time.under && time.under < 0.7 * quickest) {
      unread.push(`${what} (nobody could swim ${want.events.map((e) => eventName(`${e}-${course}`)).join(' or ')} that fast)`);
      continue;
    }
    if ((time.under && want.under) || (time.atLeast && want.atLeast)) {
      unread.push(`${what} (${want.events.map((e) => eventName(`${e}-${course}`)).join(' or ')} already has a time)`);
      continue;
    }
    Object.assign(want, { bound: true, from: Math.min(want.from, time.at), to: Math.max(want.to, time.end), ...(time.under && { under: time.under }), ...(time.atLeast && { atLeast: time.atLeast }) });
  }
  // "Breaststrokers or butterflyers" and "100 free under 50 or 200 free under 1:50" are choices; "and" means both.
  const joined = [];
  const distancesOf = (want) => [...new Set(want.events.map((e) => parseEvent(`${e}-Y`).distance))].join();
  for (const want of wants.filter((w) => !w.impossible)) {
    const last = joined.at(-1);
    if (!last || !/^[\s,]*(?:or|\/)\s*(?:(?:who|that|can|go(?:es)?|swims?|are|is|the|an?) )*$/i.test(original.slice(last.to, want.from))) {
      joined.push(want);
      continue;
    }
    const sameRelay = last.relay === want.relay;
    const sharesTime = !last.or.length && (sameRelay || distancesOf(last) === distancesOf(want)) && !last.bound && (!want.bound || distancesOf(last) === distancesOf(want));
    if (sharesTime) {
      Object.assign(last, {
        events: [...last.events, ...want.events],
        relay: last.relay && want.relay && !sameRelay ? null : last.relay ?? want.relay, // both kinds asked for: either will do
        bound: want.bound, under: want.under, atLeast: want.atLeast, splits: want.splits,
      });
    } else last.or.push(want);
    last.to = want.to;
  }
  // "Sprinters under 21 in the 50 free": the group word adds nothing once one of its events has a time.
  const useful = joined.filter((w) => w.bound || w.or.length || !joined.some((o) => o.bound && !o.or.length && o.events.every((e) => w.events.includes(e))));
  const asFilter = (w) => ({
    events: [...new Set(w.events)].map((e) => `${e}-${course}`), under: w.under, atLeast: w.atLeast,
    final: null, drop: null, finish: null, relay: w.relay ?? null, splits: w.splits, or: w.or.map(asFilter),
  });
  f.wants = useful.map(asFilter);
  if (drop) drop.since = since ?? 'season';
  else if (since) unread.push('the date range (it only works with time drops)');
  if (drop || finish || final) {
    if (!f.wants.length) f.wants.push({ events: [], under: null, atLeast: null, splits: [], or: [] });
    for (const want of f.wants.flatMap((w) => [w, ...w.or])) {
      const scored = !want.events.length || want.events.some((e) => ['M', 'F'].some((g) => finalFor(store, e, g, 1)));
      if (final && !scored) unread.push(`scoring in the ${want.events.map(eventName).join(' or ')} (it is not an individual event at the conference meet)`);
      Object.assign(want, { drop, finish, final: scored ? final : null });
    }
  }

  take(/\b(?:top|first|best|fastest|give me|show(?: me)?)\s+(\d{1,2})\b/g, (_, n) => { f.limit = +n; });
  take(/\b(?:highest|best) recruit(?:ing)? scores?\b|\b(?:overall|best overall|all-around)\b/g, () => { f.sort = 'score'; });
  take(/\b(?:highest|best) gpas?\b|\bsmartest\b/g, () => { f.sort = 'gpa'; });

  f.sort = sortBy ?? f.sort;

  const leftover = (left.replace(/\0+/g, ' ').match(/[a-z0-9:.'%-]+/g) ?? []).map((word) => word.replace(/^['.:-]+|['.:-]+$/g, ''))
    .filter((word) => word && !FILLER.has(word) && !FILLER.has(word.replace(/'s$/, '')));
  // A last name on its own. "Like Rutherglen" asks for something else, so it is left for Claude.
  const surname = leftover.length === 1 && !f.name && !f.similarTo && !/\b(?:like|similar|than)\b/.test(left)
    && store.swimmers.find((s) => s.last.toLowerCase() === leftover[0].replace(/'s$/, ''))?.last;
  if (surname) f.name = surname;
  else unread.push(...leftover);
  return { filters: refined ? merge(previous, f) : f, unread, corrected, refined, open: null };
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
