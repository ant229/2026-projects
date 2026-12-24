// The built-in question reader. It works offline, and lists any words it could not use.

import { EMPTY } from './filters.js';
import { fullName, parseEvent, readClock } from './format.js';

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
swim swims swimming swam race races racing time times event events go goes going went run runs yards yard scy short course high school hs college coach
team program interested study studying major majoring still only just let's lets out more most least about around already really very class grade
their under over sorted sort order rank ranked ranking first anyone someone somebody everybody everyone who's whos personal record pr pb prs bests career`.split(/\s+/));

const REFINE = /^\s*(?:only|just|now|and|also|but|what about|how about|same|narrow|limit|make (?:it|that)|of (?:those|these|them)|which of|who of|actually|then)\b/i;

/**
 * Read a question. Returns { filters, unread, refined, open }.
 * `unread` holds the words that matched nothing. `previous` is used when the coach is narrowing a search.
 */
export function readQuestion(question, store, previous = null) {
  const today = store.asOf;
  const original = question.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-');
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

  // "Not" comes before everything else, or the words after it would be read as their opposite.
  take(/\b(?:not|isn't|aren't|never) uncommitted\b/g, () => { f.committed = true; });
  take(/\b(?:un|(?:not|never|hasn't|haven't|isn't|aren't)(?: \w+ing| been| yet| already| verbally)* |non-?)committed(?: yet)?\b|\b(?:no|without an?) commitments?(?: yet)?\b|\bstill (?:available|on the market|open)\b|\bavailable\b/g, () => { f.committed = false; });
  // Nothing else can be excluded, so the whole phrase is reported instead of guessed at.
  take(/\b(?:not|no|non|never|nor|neither|except(?: for)?|excluding|exclude|without|besides|(?<!\bat )least|\w+n't|cannot|nobody|no one|none)\b(?:[^,.;?!]|\.(?=\d)|(?<=\bst)\.)*?(?=[,;?!]|(?<!\bst)\.(?!\d)|\s(?:but|who|with|whose)\b|$)/g, (whole) => { unread.push(whole.replace(/\0+/g, '…').trim()); });

  // Names first, so "Cole" or "Harper" are not mistaken for anything else.
  const names = [];
  for (const s of store.swimmers) {
    const at = left.indexOf(fullName(s).toLowerCase());
    if (at >= 0) { names.push([at, s]); take(fullName(s).toLowerCase()); }
  }
  take(/\0's\b/g);
  names.sort((a, b) => a[0] - b[0]);
  if (names.length > 1) {
    return { filters: f, unread, refined: false, open: `compare-${names.slice(0, 3).map(([, s]) => s.id).join('-')}` };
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
  take(/\b(?:class(?:es)? of |grad(?:uat\w+)?(?: in| year)? )?(20[23]\d)(?:'?s)?(?: grad(?:uate)?s?\b| class\b)?/g, (_, y) => grads(+y));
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
  for (const match of original.matchAll(/\b[A-Z]{2}\b/g)) {
    if (match[0] !== 'IM' && Object.values(STATE_NAMES).includes(match[0]) && !left.slice(match.index, match.index + 2).includes('\0')) {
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
    take(new RegExp(`\\b${pattern}\\b`, 'g'), (whole) => { unread.push(whole); });
  }
  const gpa = (_, a) => { f.gpaMin = Number(a); };
  take(/\bgpas?(?: (?:of|is|that's))?(?: (?:at least|above|over|higher than|better than|greater than|minimum))?\s*(?:of )?([0-4]\.\d{1,2}|[34])\b\+?(?: or (?:higher|better|above|up))?/g, gpa);
  take(/(?:\b(?:at least|above|over|higher than|better than|minimum)(?: an?)?\s+)?(?:\b)([0-4]\.\d{1,2}|[34])\+?(?: or (?:higher|better|above))?\s*(?:minimum )?gpas?\b(?: (?:or|and) (?:higher|better|above|up))?/g, gpa);
  take(/\b(?:strong|good|high|great) (?:students?|grades|academics|gpas?)\b/g, () => { f.gpaMin = 3.7; });
  for (const [pattern, major] of MAJORS) take(pattern, () => { f.major = major; });
  take(/\bundecided\b/g, () => { f.major = 'Undecided'; });

  const cm = (feet, inches) => Math.round((feet * 12 + Number(inches || 0)) * 2.54);
  take(/(\bunder |\bshorter than |\bat most )?\b([4-7])(?:'|\s*(?:ft|feet|foot)\b)\s*(\d{1,2})?(?:"|''|\s*in(?:ches)?\b)?(?: (?:or|and) (?:taller|over|up|above))?(?:\s*tall\b)?/g, (_, shorter, feet, inches) => {
    f[shorter ? 'heightMax' : 'heightMin'] = cm(feet, inches);
  });
  take(/\b(?:taller than|at least|over|above|tall(?:er)?)(?=\s*\0)/g, (_, at) => (f.heightMin === null ? false : undefined));
  take(/\btall\b/g, () => { f.heightMin ??= 185; });

  // What the coach's own program needs
  take(/\b(?:fills?|covers?|fix|address|fits?|match|meets?|help (?:with|fill))?\s*(?:our|my|the|a|team|program)?\s*(?:team |program |roster )?(?:gaps?|holes?|needs|weak(?:nesse?s?| spots?| events?))\b/g, () => { f.needs = true; });

  // Drops, finishing speed and scoring all attach to an event later
  let drop = null;
  const dropSize = (text) => {
    const m = /(\d+(?:\.\d+)?)\s*(%|percent|sec\w*|s\b)?/.exec(text);
    return m ? (/^(%|percent)$/.test(m[2] ?? '') ? { percent: +m[1] } : { seconds: +m[1] }) : {};
  };
  let since = null;
  take(/\b(?:(?:in|over|during) )?(?:this|the current) (?:season|year)\b|\bso far\b|\brecently\b|\blately\b|\bsince (?:last (?:season|summer|year)|september)\b/g, () => { since = 'season'; });
  take(/\b(?:in |over |during |within )?(?:the )?(?:last|past) (?:12 months|year|twelve months)\b|\byear over year\b/g, () => { since = 'year'; });
  take(/\b(?:over|during|across|in) (?:their|the) (?:whole )?careers?\b|\ball[- ]time\b/g, () => { since = 'career'; });
  take(/\b(?:have |has |who |are |is )?(?:drop(?:s|ped|ping)?|cut(?:ting)?|improv(?:ed|es?|ing)|shaved|taken off)(?: (?:by|their times?|times?|off))?(?: (?:more than|at least|over|by))?\s*(\d+(?:\.\d+)?\s*(?:%|percent\b|sec(?:ond)?s?\b|s\b)?)(?: or more)?/g, (whole, size) => { drop = dropSize(size); });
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

  // Times that follow "under" and the like come first: in "100 free under 50 or 200 free", 50 is a time.
  const times = [];
  const T = '(\\d{1,2}:\\d{2}(?:\\.\\d{1,2})?|\\d{2}(?:\\.\\d{1,2})?)';
  const addTime = (limits, whole, at) => {
    if (Object.values(limits).some((v) => v === null)) return false;
    times.push({ ...limits, at, end: at + whole.length });
  };
  take(new RegExp(`\\b(?:between|from)\\s+${T}\\s*(?:and|to|-)\\s*${T}`, 'g'), (whole, a, b, at) => addTime({ atLeast: readClock(a), under: readClock(b) }, whole, at));
  take(new RegExp(`\\b${T}\\s*(?:or|and)\\s+(?:faster|under|better|quicker|below)`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));
  take(new RegExp(`\\b(?:slower than|over|above|at least)\\s+(?:a\\s+)?${T}(?![\\d:%])`, 'g'), (whole, a, at) => addTime({ atLeast: readClock(a) }, whole, at));
  take(new RegExp(`\\b(?:is |are |go(?:es)? |been |swims? |times? )*(?:under|sub|below|faster than|quicker than|better than|broken|broke|breaks?|beats?|less than)[\\s-]*(?:a\\s+|of\\s+)?${T}(?![\\d:%])`, 'g'), (whole, a, at) => addTime({ under: readClock(a) }, whole, at));
  const anyStroke = STROKE_WORDS.map(([, words]) => words).join('|');
  take(new RegExp(`(?<=\\b(?:${anyStroke}) )(?:in|at|of)\\s+(\\d{2}(?:\\.\\d{1,2})?)(?=\\s*(?:,|and|or)\\s)`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));

  // Events and times, linked by position in the sentence
  let course = 'Y';
  take(/\blong course(?: met(?:er|re)s?)?\b|\blcm\b/g, () => { course = 'L'; });
  take(/\bshort course(?: yards)?\b|\bscy\b/g);
  const events = [];
  const addEvent = (list, at, length) => events.push({ events: list, at, end: at + length });
  const distances = { Y: ['50', '100', '200', '400', '500', '1000', '1650'], L: ['50', '100', '200', '400', '800', '1500'] };
  take(/\b(?:the )?mile(?:rs?)?\b/g, (whole, at) => addEvent([course === 'Y' ? '1650-free' : '1500-free'], at, whole.length));
  take(/\b200 relays?\b|\brelays?\b/g, (whole) => { unread.push(whole); });
  for (const [stroke, words] of STROKE_WORDS) {
    // "100 fly", "100 and 200 fly", "100/200 fly"
    take(new RegExp(`(?<![:.\\d])(\\d{2,4}(?:(?:\\s*(?:,|/|and|or|&|\\+)\\s*|\\s+)\\d{2,4})*)\\s*(?:yard |meter |m |y )?(?:${words})\\b`, 'g'), (whole, list, at) => {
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
      const every = store.events.filter((e) => parseEvent(e).stroke === stroke && e.endsWith(course) && parseEvent(e).distance >= (course === 'L' ? 100 : 50));
      addEvent(every.map((e) => e.slice(0, -2)), at, whole.length);
    });
  }
  take(/\bthe 50\b/g, (whole, at) => addEvent(['50-free'], at, whole.length));
  events.sort((a, b) => a.at - b.at);

  take(new RegExp(`\\b(?:at|of|a|in|around|about)?\\s*(\\d{1,2}:\\d{2}(?:\\.\\d{1,2})?)(?:\\s*(?:or so|ish))?`, 'g'), (whole, a, at) => addTime({ under: readClock(a) + 1 }, whole, at));
  times.sort((a, b) => a.at - b.at);

  // from and to cover the event and its time; or holds other ways to meet the same requirement.
  const wants = events.map((e) => ({ ...e, from: e.at, to: e.end, under: null, atLeast: null, bound: false, or: [] }));
  for (const time of times) {
    const next = wants.find((w) => w.at >= time.end);
    const before = wants.filter((w) => w.end <= time.at + 1).at(-1);
    const link = next && original.slice(time.end, next.at);
    const nextIsClose = next && !next.bound && /^\s*(?:(?:in|for|on) )?(?:the |a |her |his |their )?\s*$/i.test(link);
    const want = nextIsClose ? next : before ?? next;
    if (!want) { unread.push(`${original.slice(time.at, time.end).trim()} (which event?)`); continue; }
    Object.assign(want, { bound: true, from: Math.min(want.from, time.at), to: Math.max(want.to, time.end), ...(time.under && { under: time.under }), ...(time.atLeast && { atLeast: time.atLeast }) });
  }
  // "Breaststrokers or butterflyers" and "100 free under 50 or 200 free under 1:50" are choices; "and" means both.
  const joined = [];
  const distancesOf = (want) => [...new Set(want.events.map((e) => parseEvent(`${e}-Y`).distance))].join();
  for (const want of wants) {
    const last = joined.at(-1);
    if (!last || !/^[\s,]*(?:or|\/)\s*(?:(?:who|that|can|go(?:es)?|swims?|are|is|the|an?) )*$/i.test(original.slice(last.to, want.from))) {
      joined.push(want);
      continue;
    }
    const sharesTime = !last.or.length && !last.bound && (!want.bound || distancesOf(last) === distancesOf(want));
    if (sharesTime) Object.assign(last, { events: [...last.events, ...want.events], bound: want.bound, under: want.under, atLeast: want.atLeast });
    else last.or.push(want);
    last.to = want.to;
  }
  // "Sprinters under 21 in the 50 free": the group word adds nothing once one of its events has a time.
  const useful = joined.filter((w) => w.bound || w.or.length || !joined.some((o) => o.bound && !o.or.length && o.events.every((e) => w.events.includes(e))));
  const asFilter = (w) => ({
    events: [...new Set(w.events)].map((e) => `${e}-${course}`), under: w.under, atLeast: w.atLeast,
    final: null, drop: null, finish: null, or: w.or.map(asFilter),
  });
  f.wants = useful.map(asFilter);
  if (drop) drop.since = since ?? 'season';
  else if (since) unread.push('the date range (it only works with time drops)');
  if (drop || finish || final) {
    if (!f.wants.length) f.wants.push({ events: [], under: null, atLeast: null, or: [] });
    for (const want of f.wants.flatMap((w) => [w, ...w.or])) Object.assign(want, { drop, finish, final });
  }

  take(/\b(?:top|first|best|fastest|give me|show(?: me)?)\s+(\d{1,2})\b/g, (_, n) => { f.limit = +n; });
  take(/\b(?:highest|best) recruit(?:ing)? scores?\b|\b(?:overall|best overall|all-around)\b/g, () => { f.sort = 'score'; });
  take(/\b(?:highest|best) gpas?\b|\bsmartest\b/g, () => { f.sort = 'gpa'; });

  for (const word of left.replace(/\0+/g, ' ').match(/[a-z0-9:.'%-]+/g) ?? []) {
    const bare = word.replace(/^['.:-]+|['.:-]+$/g, '');
    if (bare && !FILLER.has(bare) && !FILLER.has(bare.replace(/'s$/, ''))) unread.push(bare);
  }
  return { filters: refined ? merge(previous, f) : f, unread, refined, open: null };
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
    const same = out.wants.find((w) => w.events.join() === key && !w.or.length);
    const choice = out.wants.findIndex((w) => [w, ...w.or].some((o) => o.events.join() === key));
    if (!same && choice >= 0) out.wants[choice] = want; // picking one side of an either-or
    else if (same) for (const [key, value] of Object.entries(want)) { if (value !== null) same[key] = value; }
    else out.wants.push(want);
  }
  return out;
}
