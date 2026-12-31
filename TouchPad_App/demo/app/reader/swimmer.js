// Reads what a question says about the swimmer: names, class, gender, places, commitment, grades and height.

import { fullName } from '../format.js';
import { ANY_STROKE, FILLER, MAJORS, REGIONS, STATE_NAMES } from './words.js';

/** Runs before every other step, or the words after a "not" would be read as their opposite. */
export function readExclusions(q) {
  const { filters: f, take, unread } = q;
  take(/\b(?:not|isn't|aren't|never) uncommitted\b/g, () => { f.committed = true; });
  take(/\b(?:un|(?:not|never|hasn't|haven't|isn't|aren't)(?: \w+ing| been| yet| already| verbally)* |non-?)(?:committed|signed)(?: yet| anywhere)*\b|\b(?:no|without an?) commitments?(?: yet)?\b|\bstill (?:available|on the market|open)\b|\bavailable\b|\bopen(?= (?:recruits?|prospects?|swimmers?)\b)|\b(?:left|remaining)(?= in (?:the )?(?:class|20|\d+ )|\?|$)/g, () => { f.committed = false; });
  // Nothing else can be excluded, so the whole phrase is reported instead of guessed at.
  take(/\b(?:not|no|non|never|nor|neither|except(?: for)?|excluding|exclude|without|besides|(?:everyone|everybody|anyone|anybody|all|anywhere) but|(?<!\bat )least|\w+n't|cannot|nobody|no one|none)\b(?:[^,.;?!]|\.(?=\d)|(?<=\bst)\.)*?(?=[,;?!]|(?<!\bst)\.(?!\d)|\s(?:but|who|with|whose)\b|$)/g, (whole) => { unread.push(whole.replace(/\0+/g, '…').trim()); });
}

/** Swimmers named in full, before "Cole" or "Harper" can be mistaken for anything else. Two or more names ask for a comparison, and its address is returned. */
export function readNames(q) {
  const { filters: f, original, store, take, unread } = q;
  const names = [];
  for (const s of store.swimmers) {
    const name = fullName(s).toLowerCase();
    if (!q.left.includes(name)) continue;
    // Nobody can be searched for by being faster than someone else.
    take(new RegExp(`\\b(?:\\w+er than|as \\w+ as) ${name}`, 'g'), (whole) => { unread.push(whole); });
    const at = q.left.indexOf(name);
    if (at >= 0) { names.push([at, s]); take(name); }
  }
  take(/\0's\b/g);
  names.sort((a, b) => a[0] - b[0]);
  if (names.length > 1) return `compare-${names.slice(0, 3).map(([, s]) => s.id).join('-')}`;
  if (names.length) {
    const before = original.slice(0, names[0][0]);
    if (/\b(?:like|similar to|resembles?|comparable to|same as)\s*$/i.test(before)) f.similarTo = fullName(names[0][1]);
    else f.name = fullName(names[0][1]);
    take(/\b(?:similar|comparable|resembles?|same)\b/g);
  }
  return null;
}

/** A team, or the town it is in. */
export function readTeam(q) {
  const { filters: f, store, take } = q;
  for (const team of store.teams) {
    if (q.left.includes(team.name.toLowerCase())) { f.team = team.name; take(team.name.toLowerCase()); break; }
  }
  if (!f.team) {
    const towns = [...new Set(store.teams.map((t) => t.city))];
    const town = towns.find((t) => q.left.includes(t.toLowerCase()));
    if (town) { f.team = town; take(town.toLowerCase()); }
  }
}

/** Class year and gender. */
export function readClassAndGender(q) {
  const { filters: f, store, take, unread } = q;
  const senior = Number(store.asOf.slice(0, 4)) + (Number(store.asOf.slice(5, 7)) >= 7 ? 1 : 0);
  take(/\b(?:in|during|from|since) (?:20[01]\d|202[0-6])\b/g, (whole) => { unread.push(whole); });
  // "Replace our senior flyer" describes someone already on the team, not the recruit.
  take(new RegExp(`\\breplac(?:e|es|ing)(?: (?:our|my|the|an?))?(?: (?:graduating|departing|seniors?|best|top))*(?= (?:${ANY_STROKE}|sprint|distance|\\d))`, 'g'));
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
  // "2027 M 100 fly", but not "100 M"
  for (const { 0: letter, index } of q.original.matchAll(/(?<![\w'.])(?<!(?<!\d)\d{2,3} )[MWF](?= \d)/g)) {
    f.gender ??= letter === 'M' ? 'M' : 'F';
    q.left = `${q.left.slice(0, index)}\0${q.left.slice(index + 1)}`;
  }
}

/** States and regions, then commitment, which exclusions have already had their turn at. */
export function readPlaces(q) {
  const { filters: f, original, take } = q;
  const states = (codes) => { f.states = [...new Set([...f.states, ...codes])]; };
  for (const [pattern, codes] of REGIONS) take(pattern, () => states(codes));
  for (const name of Object.keys(STATE_NAMES).sort((a, b) => b.length - a.length)) {
    take(new RegExp(`\\b${name}\\b`, 'g'), () => states([STATE_NAMES[name]]));
  }
  // In a question typed in capitals, IN, OR and ME are words and not Indiana, Oregon and Maine.
  const shouted = !/[a-z]/.test(original);
  for (const match of original.matchAll(/\b[A-Z]{2}\b/g)) {
    if (match[0] !== 'IM' && !(shouted && FILLER.has(match[0].toLowerCase())) && Object.values(STATE_NAMES).includes(match[0]) && !q.left.slice(match.index, match.index + 2).includes('\0')) {
      states([match[0]]);
      q.left = `${q.left.slice(0, match.index)}\0\0${q.left.slice(match.index + 2)}`;
    }
  }

  if (f.states.length || f.team) take(/\b(?:in-state|local)\b/g); // the place says which

  take(/\b(?:already |verbally )?committed\b/g, () => { f.committed = true; });
}

/** GPA and what they want to study. */
export function readGrades(q) {
  const { filters: f, take, unread } = q;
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
  take(/(?<![\d:.]|\b(?:drop|cut|improv|shav|lost|by|off|least)\w* )([2-4]\.\d{1,2})\+(?! ?(?:%|percent|s\b|sec))/g, gpa);
  for (const [pattern, major] of MAJORS) take(pattern, () => { f.major = major; });
  take(/\bundecided\b/g, () => { f.major = 'Undecided'; });
}

/** Height, and whether the coach asked for their own team's gaps. */
export function readHeightAndNeeds(q) {
  const { filters: f, take, unread } = q;
  const cm = (feet, inches) => Math.round((feet * 12 + Number(inches || 0)) * 2.54);
  take(/(\bunder |\bshorter than |\bat most )?\b([4-7])(?:'|\s*(?:ft|feet|foot)\b)\s*(\d{1,2})?(?:"|''|\s*in(?:ches)?\b)?(?: (?:or|and) (?:taller|over|up|above))?(?:\s*tall\b)?/g, (_, shorter, feet, inches) => {
    f[shorter ? 'heightMax' : 'heightMin'] = cm(feet, inches);
  });
  take(/\b(under |shorter than |at most )?(1[2-9]\d|2[0-2]\d) ?(?:cm|centimet(?:er|re)s?)\b(?: (?:(?:or|and) (?:taller|over|up|above)|tall))?/g, (_, shorter, size) => {
    f[shorter ? 'heightMax' : 'heightMin'] = Number(size);
  });
  take(/\b(?:taller than|at least|over|above|tall(?:er)?)(?=\s*\0)/g, () => (f.heightMin === null ? false : undefined));
  take(/\btall\b/g, () => { f.heightMin ??= 185; });

  take(/\b(?:best|main|strongest|favou?rite) (?:event|stroke)\b/g, (whole) => { unread.push(whole); });

  // What the coach's own program needs
  take(/\b(?:fills?|covers?|fix|address|fits?|match|meets?|help (?:with|fill))?\s*(?:our|my|the|a|team|program)?\s*(?:team |program |roster )?(?:gaps?|holes?|needs|weak(?:nesse?s?| spots?| events?))\b/g, () => { f.needs = true; });
}
