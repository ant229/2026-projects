// Reads parts of races, improvement, finishing speed, scoring and times. Each keeps its place in the
// question, so that wants.js can tell which event it belongs to.

import { readClock } from '../format.js';
import { ANY_STROKE, LEG_WORD, legOf, LEGS, NUMBER_WORDS } from './words.js';

/** Parts of a race. */
export function readPortions(q) {
  const { original, portions, take, unread } = q;
  // "second 50", "last 100", "back half under 1:00", "breast leg of the 200 IM"
  const addPortion = (which, size, at, length) => portions.push({ which, size, at, end: at + length });
  const imLeg = (whole, word, at) => addPortion(LEGS.indexOf(legOf(word)) + 1, 'im leg', at, whole.length);
  take(new RegExp(`\\b(${LEG_WORD})(?: (?:leg|split|portion|part)s?)?(?= (?:(?:under|sub|below|faster than) [\\d:.]+ )?(?:of|in|on|during) (?:(?:the|a|an|their|her|his) )?(?:[24]00 )?(?:im|individual medley)\\b)`, 'g'), imLeg);
  take(new RegExp(`(?<=\\b(?:[24]00 )?im )(${LEG_WORD}) (?:leg|split)s?\\b`, 'g'), imLeg);
  // "200 IM under 2:00 with a breast leg under 34"
  if (/\b[24]00 (?:im|individual medley)\b/.test(q.left) && !/\brelay/.test(q.left)) take(new RegExp(`(?<!\\d )\\b(${LEG_WORD}) (?:leg|split)s?\\b`, 'g'), imLeg);
  const nth = { first: 1, '1st': 1, opening: 1, front: 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5, sixth: 6, '6th': 6, seventh: 7, '7th': 7, eighth: 8, '8th': 8, ninth: 9, '9th': 9, tenth: 10, '10th': 10, last: 'last', final: 'last', closing: 'last', back: 'last' };
  // One part cannot be compared with another.
  const than = '(?:\\d+(?:\\.\\d+)? (?:sec(?:ond)?s?) )?(?:faster|quicker|slower|better|lower) than|as (?:fast|quick) as';
  take(new RegExp(`\\b(?:${than}) (?:(?:the|their|her|his|its) )?(?:${Object.keys(nth).join('|')})\\b(?: (?:half|one|\\d{2,3}s?))?`, 'g'), (whole) => { unread.push(whole); });
  take(new RegExp(`\\b(?<!\\d ?(?:(?:yards?|y|m|met(?:er|re)s?) )?(?=back))(${Object.keys(nth).join('|')}) (\\d{2,3})(?:s\\b|\\b)(?: ?(?:yards?|yds?|meters?|m|y)\\b)?(?: splits?\\b)?(?!\\s*(?:${ANY_STROKE}|months?|weeks?|days?|years?|swimmers?|recruits?|names?|results?|people|kids|athletes|wom[ae]n|m[ae]n|girls?|boys?|\\0)(?:\\b|\\0))`, 'g'), (whole, word, size, at) => {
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
}

/** Dropped time, how much, and since when. */
export function readDrops(q) {
  const { filters: f, take } = q;
  const dropSize = (text) => {
    const m = /(\d+(?:\.\d+)?|\.\d+)\s*(%|percent|min|sec\w*|s\b)?/.exec(text);
    if (!m) return {};
    return /^(%|percent)$/.test(m[2] ?? '') ? { percent: +m[1] } : { seconds: +m[1] * (m[2]?.startsWith('min') ? 60 : 1) };
  };
  take(/\bfaster this (?:season|year) than last(?: (?:season|year))?\b/g, () => { q.drop = {}; q.since = 'season'; });
  take(/\b(?:(?:in|over|during) )?(?:this|the current) (?:season|year|fall|winter)\b|\bso far\b|\brecently\b|\blately\b|\bsince (?:last (?:season|summer|year)|september)\b/g, () => { q.since = 'season'; });
  take(/\b(?:in |over |during |within )?(?:the )?(?:last|past) (?:12 months|year|twelve months)\b|\byear over year\b/g, () => { q.since = 'year'; });
  take(/\b(?:over|during|across|in) (?:their|the) (?:whole )?careers?\b|\ball[- ]time\b/g, () => { q.since = 'career'; });
  take(/\b(?:have |has |who |are |is )?(?:drop(?:s|ped|ping)?|cut(?:ting)?|improv(?:ed|es?|ing)|shaved|lost|taken off)(?: (?:by|their times?|times?|off))?(?: (?:more than|at least|over|by))?\s*((?:\d+(?:\.\d+)?|\.\d+)\s*(?:%|percent\b|min(?:ute)?s?\b|sec(?:ond)?s?\b|s\b)?)(?: or more)?(?: off)?/g, (whole, size) => {
    if (/^(?:[5-9]\d|\d{3,})$/.test(size.trim())) return false; // "biggest drop 100 free": a distance, not 100 seconds
    q.drop = dropSize(size);
    return undefined;
  });
  take(/\b(?:(?:the )?(?:biggest|largest|best|most|big|huge|fast|quickly|rapidly|really|a lot of|lots of) )?(?:time[- ]?)?(?:drop(?:s|ped|pers?|ping)?|improv(?:ed|ing|es?|ements?|ers?))(?: (?:the )?(?:most|quickly|rapidly|fast|a lot|(?:their )?times?))?(?: time)?\b/g, () => { q.drop ??= {}; });
  take(/\b(?:getting faster|on the rise|trending(?: up| down)?|breakout|breaking out|late bloomers?|momentum)\b/g, () => { q.drop ??= {}; });
  take(/\b(?:got(?:ten)?|getting) (?:a lot |much |way )?faster\b/g, () => { q.drop ??= {}; });
  // A best time this season is a drop from every season before it.
  if (q.since) take(/\b(?:went|set|swam|hit|had|got) (?:an? )?(?:new )?(?:best times?|personal (?:best|record)s?|prs?|pbs?)\b/g, () => { q.drop ??= {}; });
  if (q.drop) f.sort = 'drop';
}

/** Finishing speed, and scoring at the conference meet. */
export function readFinishAndScoring(q) {
  const { filters: f, take } = q;
  take(/\b(?:(?:strong|great|good|fast|best) )?(?:back[- ]half(?:ers?)?|negative[- ]split(?:s|ters?|ting)?|clos(?:es?|ers?|ing)(?: (?:hard|well|strong|fast|speed))?|finish(?:es|ers?|ing)?(?: (?:hard|well|strong|fast|speed))?|come home (?:fast|strong|hard))\b/g, () => { q.finish = 'strong'; });
  take(/\b(?:go(?:es)? out (?:fast|hard)|front[- ]half(?:ers?)?|(?:fast|quick) starts?(?:ers?)?|early speed)\b/g, () => { q.finish = 'fast start'; });

  take(/\b(?:at least |score in |swim )*(\d|one|two|three|four|five|six)(?: or more|\+)? (?:events? (?:that |they |who )?(?:would |could |can )?(?:score|scoring)\w*(?: in)?|scoring events?|conference(?:[- ]level)? events?)(?: (?:at|in) (?:our |the )?(?:conference|conf)(?: meet| championships?)?)?/g, (_, n) => { f.scoringEvents = NUMBER_WORDS[n] ?? +n; });
  take(/\b(?:would |could |can )?scor(?:e|es|ing) in (?:at least )?(\d|one|two|three|four|five|six)(?: or more|\+)? events?(?: (?:at|in) (?:our |the )?(?:conference|conf)(?: meet| championships?)?)?/g, (_, n) => { f.scoringEvents = NUMBER_WORDS[n] ?? +n; });
  take(/\b(?:versatile|versatility|multi-?event)\b/g, () => { f.scoringEvents ??= 3; });
  take(/\b(?:(?:would|could|can|will|to) )?(?:(?:have )?(?:made?|reach|qualify for|get into|in) )?(?:an? |the |our |conference )*([abc])[- ]finals?\b(?: (?:times?|at|in|our|the|conference|championships?|meet)\b)*/g, (_, x) => { q.final = x.toUpperCase(); });
  take(/\btop (?:8|eight)(?= (?:at|in) (?:our |the )?conf)/g, () => { q.final = 'A'; }); // eight lanes
  take(/\bconference[- ](?:level|caliber)\b|\b(?:make an? )?(?:immediate |big )?impact(?= (?:at|in) (?:our |the )?conf)/g, () => { q.final ??= 'C'; });
  take(/\b(?:(?:would|could|can|will|to) )?(?:scor(?:e|es|ing|ers?)|(?:make|reach) (?:a |the )?finals?)\b(?: (?:points|for us|at|in|our|the|conference|conf|championships?|meet)\b)*/g, () => { q.final ??= 'C'; });
  if (q.final) take(/\b(?:right away|immediately)\b/g);
  if (q.final) take(/\b(?:at|in) (?:our |the |a )?(?:conference|conf|championships?)(?: (?:meet|championships?))?\b/g);
}

const T = '(\\d{1,2}:\\d{2}(?:\\.\\d{1,2})?|\\d{2}(?:\\.\\d{1,2})?)';
const inOrder = (a, b) => [readClock(a), readClock(b)].sort((x, y) => x - y);
/** Gives false, so the words stay unread, when one of the times is not a real one, such as 1:75. */
function keepTime(q, limits, whole, at) {
  if (Object.values(limits).some((v) => v === null)) return false;
  q.times.push({ ...limits, at, end: at + whole.length });
  return undefined;
}

/** Times that say they are times. The rest wait for readLateTimes, or a distance could pass for one. */
export function readTimes(q) {
  const { original, portions, take, unread } = q;
  const addTime = (...args) => keepTime(q, ...args);
  // Times that follow "under" and the like come first: in "100 free under 50 or 200 free", 50 is a time.
  const improvement = (whole) => { unread.push(`${whole} (drops can be searched by size, such as "dropped 5 seconds")`); };
  take(new RegExp(`\\b(between|from)\\s+${T}\\s*(?:and|&|to|-)\\s*${T}`, 'g'), (whole, word, a, b, at) => {
    const [low, high] = inOrder(a, b);
    // "From 1:45 to 1:40" is one swimmer's improvement, not a range.
    if (word === 'from' && low !== readClock(a)) return improvement(whole);
    return addTime({ atLeast: low, under: high }, whole, at);
  });
  // "200 fly 1:48-1:52". A colon or point is needed, so "200-400" stays two distances.
  take(new RegExp(`(?<![:.\\d])(?=\\d+[:.]|\\d+\\s*(?:to|-)\\s*\\d+[:.])${T}\\s*(?:to|-)\\s*${T}(?![\\d:%])`, 'g'), (whole, a, b, at) => {
    const [low, high] = inOrder(a, b);
    if (low !== readClock(a) && /\b(?:went|gone|go(?:es|ing)?|swam|swum|swims?|dropp?(?:ed|ing|s)?|improved|cut)(?: \w+)?\s+$/i.test(original.slice(0, at))) return improvement(whole);
    return addTime({ atLeast: low, under: high }, whole, at);
  });
  take(new RegExp(`\\b${T}\\s*(?:or|and)\\s+(?:(?:faster|better|quicker)\\b|(?:under|below)\\b(?!\\s+\\d))`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));
  take(new RegExp(`\\b(?:slower than|over|above|at least)\\s+(?:a\\s+)?${T}(?![\\d:%])`, 'g'), (whole, a, at) => addTime({ atLeast: readClock(a) }, whole, at));
  take(new RegExp(`\\b(?:is |are |go(?:es)? |been |swims? |times? )*(?:under|sub|below|faster than|quicker than|better than|broken|broke|breaks?|beats?|beaten|less than)[\\s-]*(?:a\\s+|of\\s+)?${T}(?![\\d:%])`, 'g'), (whole, a, at) => addTime({ under: readClock(a) }, whole, at));
  take(new RegExp(`\\b(?:around|about)\\s+${T}(?=\\s+in\\s+(?:the|a)\\b)`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));
  take(new RegExp(`(?<=\\b(?:${ANY_STROKE}) )(?:in|at|of)\\s+(\\d{2}(?:\\.\\d{1,2})?)(?=\\s*(?:,|and|or)\\s)`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));

  take(new RegExp(`(?<=\\b(?:${LEG_WORD})(?: (?:leg|split))? )(?:in|at)\\s+${T}(?=\\s+(?:on|in|of|from) [^,;]{0,20}\\brelay)`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));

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
}

/** Times that only their place gives away, once every distance has been read. */
export function readLateTimes(q) {
  const { events, take, times } = q;
  const addTime = (...args) => keepTime(q, ...args);
  take(new RegExp(`\\b(?:at|of|a|in|around|about)?\\s*(\\d{1,2}:\\d{2}(?:\\.\\d{1,2})?)(?:\\s*(?:or so|ish))?`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));
  // "100 free 45.5" and "100 fly 55-57": straight after an event, where a point or a range tells them from a distance.
  const afterEvent = (at) => events.some((e) => e.end === at - 1);
  take(/(?<=\0 )(\d{2}) ?(?:to|-) ?(\d{2})(?![\d:.%])/g, (whole, a, b, at) => {
    const [low, high] = inOrder(a, b);
    return afterEvent(at) ? addTime({ atLeast: low, under: high }, whole, at) : false;
  });
  take(/(?<=\0 )(\d{2}\.\d{1,2})(?![\d:%])/g, (whole, a, at) => (afterEvent(at) ? addTime({ under: readClock(a) + 1 }, whole, at) : false));
  times.sort((a, b) => a.at - b.at);
}
