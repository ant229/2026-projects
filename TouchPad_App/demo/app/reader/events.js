// Reads events and relays. Each keeps its place in the question, for wants.js.

import { parseEvent } from '../format.js';
import { ANY_STROKE, GROUPS, LEG_WORD, legOf, LEGS, STROKE_WORDS } from './words.js';

const DISTANCES = { Y: ['50', '100', '200', '400', '500', '1000', '1650'], L: ['50', '100', '200', '400', '800', '1500'] };
const keepEvent = (q, list, at, length, note = {}) => q.events.push({ events: list, at, end: at + length, ...note });

/** Yards or long course, for the whole question. */
export function readCourse(q) {
  const { take, unread } = q;
  take(/\blong course(?: met(?:er|re)s?)?\b|\blcm\b/g, () => { q.course = 'L'; });
  // College swimming is in yards, so a coach who says meters means long course.
  if (new RegExp(`\\d ?(?:m|met(?:er|re)s?) (?:${ANY_STROKE})\\b`).test(q.left)) q.course = 'L';
  take(/\bshort course(?: yards)?\b|\bscy\b/g, (whole) => {
    if (q.course === 'L') unread.push(`${whole} (one search covers yards or long course, not both)`);
  });
}

/** "The mile" is read before anything with a distance in it. */
export function readMile(q) {
  const { course, take } = q;
  take(/\b(?:the )?mile(?:rs?)?\b/g, (whole, at) => keepEvent(q, [course === 'Y' ? '1650-free' : '1500-free'], at, whole.length));
}

/** A relay question is about one swimmer's part of it: the 200 free relay is a 50 free leg. */
export function readRelays(q) {
  const { course, store, take, unread } = q;
  const addLegs = (list, whole, at, note) => {
    const legs = list.filter((e) => store.legEvents.includes(`${e}-leg-${course}`)).map((e) => `${e}-leg`);
    q.relay = true;
    if (legs.length) keepEvent(q, legs, at, whole.length, note);
    else unread.push(whole.trim());
  };
  let anchor = false; // the last leg of a medley relay is free
  if (/\bmedley relay/.test(q.left)) take(/\banchor(?:s|ed|ing)?\b/g, () => { anchor = true; });
  const medleyLegs = (total, word) => {
    const stroke = anchor ? 'free' : word && legOf(word);
    return (total ? [total / 4] : [50, 100]).flatMap((d) => (stroke ? [stroke] : LEGS).map((s) => `${d}-${s}`));
  };
  take(new RegExp(`(?<![:.\\d])\\b(?:(50|100) )?(${LEG_WORD})(?: (?:leg|split)s?)?[\\s\\0]+(?:of|on|in|for) (?:(?:the|a|an|their|our) )?(?:(200|400) )?medley relays?\\b`, 'g'), (whole, own, word, total, at) => addLegs(medleyLegs(+total || own * 4, word), whole, at, { relay: 'medley' }));
  take(new RegExp(`\\b(?:(200|400) )?medley relays?(?: (?:(${LEG_WORD}) )?(?:leg|split)s?)?\\b`, 'g'), (whole, total, word, at) => addLegs(medleyLegs(+total, word), whole, at, { relay: 'medley', anyLeg: !word && !anchor }));
  take(/\b(200|400|800) free(?:style)? relays?(?: (?:leg|split)s?)?\b/g, (whole, total, at) => addLegs([`${total / 4}-free`], whole, at, { relay: 'free' }));
  take(new RegExp(`\\b(50|100|200) (${LEG_WORD}) relay(?: (?:leg|split)s?)?\\b`, 'g'), (whole, d, word, at) => addLegs([`${d}-${legOf(word)}`], whole, at));
  take(/\b(?:(?:on|in|from|during) (?:a |the |their |any )?)?relays?(?: (?:leg|split)s?)?\b/g, (whole) => { q.onRelay = whole.trim(); });
}

/** Events by name, by group, and by distance alone. */
export function readEvents(q) {
  const { course, current, events, store, take, unread } = q;
  for (const [stroke, words] of STROKE_WORDS) {
    // "100 fly", "100 and 200 fly", "100/200 fly"
    take(new RegExp(`(?<![:.\\d])(\\d{2,4}(?:(?:\\s*(?:,|/|and|or|&|\\+)\\s*|\\s+)\\d{2,4})*)\\s*(?:yards? |met(?:er|re)s? |m |y )?(?:${words})\\b`, 'g'), (whole, list, at) => {
      const wanted = list.match(/\d+/g).filter((d) => !DISTANCES[course].includes(d) || !store.events.includes(`${d}-${stroke}-${course}`));
      if (wanted.length) unread.push(whole.trim());
      const known = list.match(/\d+/g).filter((d) => !wanted.includes(d)).map((d) => `${d}-${stroke}`);
      if (known.length) keepEvent(q, known, at, whole.length);
    });
  }
  for (const [pattern, list] of [GROUPS[2], GROUPS[0], GROUPS[1]]) take(pattern, (whole, at) => keepEvent(q, list.filter((e) => store.events.includes(`${e}-${course}`)), at, whole.length));
  // These two distances exist only in freestyle.
  take(/\b(?:the )?(500|1000|1650|800|1500)\b(?!\s*(?:%|sec))/g, (whole, d, at) => {
    if (!store.events.includes(`${d}-free-${course}`)) return false;
    keepEvent(q, [`${d}-free`], at, whole.length);
  });
  for (const [stroke, words] of STROKE_WORDS) {
    take(new RegExp(`\\b(?:${words})\\b`, 'g'), (whole, at) => {
      const every = store.events.filter((e) => parseEvent(e).stroke === stroke && e.endsWith(course) && parseEvent(e).distance >= (stroke === 'im' ? 200 : stroke === 'free' && course === 'Y' ? 50 : 100));
      keepEvent(q, every.map((e) => e.slice(0, -2)), at, whole.length, { anyDistance: stroke });
    });
  }
  // "Under 21 in the 50 and under 46 in the 100" is freestyle; "backstrokers under 50 in the 100" is not.
  const only = events.filter((e) => e.anyDistance);
  take(/\bthe (50|100|200)\b/g, (whole, d, at) => {
    const shown = events.length ? [] : current.filter((e) => e.startsWith(`${d}-`) && e.endsWith(`-${course}`));
    const stroke = only.length === 1 ? only[0].anyDistance : shown.length === 1 ? parseEvent(shown[0]).stroke : 'free';
    if (!store.events.includes(`${d}-${stroke}-${course}`)) return false;
    keepEvent(q, [`${d}-${stroke}`], at, whole.length);
    if (only.length === 1 && events.includes(only[0])) events.splice(events.indexOf(only[0]), 1);
    return undefined;
  });
}

/** Turns the events of a relay question into relay legs. */
export function settleRelays(q) {
  const { course, events, portions, store, take, unread } = q;
  if (q.onRelay) {
    const canBe = (e) => store.legEvents.includes(`${e}-leg-${course}`);
    for (const e of events) if (LEGS.includes(e.anyDistance)) e.events = [...new Set([`50-${e.anyDistance}`, ...e.events])];
    const changed = events.filter((e) => !e.events[0].endsWith('-leg') && e.events.some(canBe));
    for (const e of changed) e.events = e.events.filter(canBe).map((x) => `${x}-leg`);
    if (changed.length) q.relay = true;
    else if (!q.relay) unread.push(q.onRelay);
  }
  if (q.relay || portions.length) take(/\bsplit(?:s|ting)?\b/g);
  if (q.relay) take(/\blegs?\b/g);
  // "Breaststrokers for our medley relay" means that stroke's leg.
  const named = events.filter((e) => LEGS.includes(e.anyDistance));
  if (named.length) {
    for (const e of events.filter((x) => x.anyLeg)) {
      e.events = e.events.filter((leg) => named.some((n) => leg.includes(`-${n.anyDistance}-`)));
      for (const n of named) if (events.includes(n)) events.splice(events.indexOf(n), 1);
    }
  }
  events.sort((a, b) => a.at - b.at);
}

/** "Only under 32 in the second 50", "make it under 1:50" and "which of them dropped time" are about the event already on the page. */
export function useCurrentEvent(q) {
  const { current, events, portions, times } = q;
  if (!events.length && current.length && (portions.length || times.length || q.drop || q.finish || q.final)) {
    q.course = current[0].slice(-1);
    keepEvent(q, current.map((e) => e.slice(0, -2)), 0, 0);
  }
}
