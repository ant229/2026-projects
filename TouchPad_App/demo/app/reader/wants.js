// Works out which event each part of a race and each time belongs to, and turns the result into filters.

import { finalFor, lapsOf, ranking } from '../data.js';
import { partName } from '../filters.js';
import { eventName, parseEvent } from '../format.js';

const middle = (list) => list[Math.floor(list.length / 2)];
/** A typical time for an event across men and women, or 0 when nobody has swum it. */
function typical(store, event) {
  const times = ['M', 'F'].map((g) => middle(ranking(store, event, g))?.best.time).filter(Boolean);
  return times.reduce((a, b) => a + b, 0) / (times.length || 1);
}
/** How far a time is from a target. 0 is the same time, and twice as fast counts the same as twice as slow. */
const gap = (time, target) => (target ? Math.abs(Math.log(time / target)) : Infinity);

const OR = /^\s*,?\s*(?:or|\/)\s*(?:(?:in|on|of) )?(?:(?:the|their|her|his|an?) )?$/i;
const AND = /^\s*,?\s*(?:and|&)\s*(?:in )?(?:the )?$/i;

const linked = (q, pattern, from, to) => from <= to && pattern.test(q.original.slice(from, to));
/** The time stated straight after an event, if any. */
const timeAfter = (q, want) => q.times.find((t) => linked(q, /^\s*(?:(?:in|at|of|is|was)\s*)?$/i, want.end, t.at));
/** Whether a time looks like this part of the race rather than the whole race. */
function isPartTime({ course, store }, time, events, part) {
  const value = time.under ?? time.atLeast;
  const closest = (target) => Math.min(...events.map((e) => `${e}-${course}`).filter((e) => lapsOf(e, part)).map((e) => gap(value, target(e))));
  const forPart = (e) => { const [from, to] = lapsOf(e, part); return (typical(store, e) * (to - from) * 50) / parseEvent(e).distance; };
  return closest(forPart) < closest((e) => typical(store, e));
}

/** Gives each part of a race its own time, when one is right beside it. */
function timePortions(q) {
  const { portions, times } = q;
  for (const p of portions) {
    // Its own time is right before or after it: "under 29.5 in the second 50", "second 50 under 29.5".
    const own = times.find((t) => linked(q, /^\s*(?:split|time)?\s*(?:(?:is|was|of|in|at)\s*)?$/i, p.end, t.at))
      ?? times.find((t) => linked(q, /^\s*(?:(?:in|on|for|over|during)\s+)?(?:(?:the|their|her|his|a)\s+)?$/i, t.end, p.at));
    if (own) {
      times.splice(times.indexOf(own), 1);
      Object.assign(p, { under: own.under ?? null, atLeast: own.atLeast ?? null, from: Math.min(p.at, own.at), to: Math.max(p.end, own.end) });
    } else Object.assign(p, { under: null, atLeast: null, from: p.at, to: p.end });
  }
  portions.sort((x, y) => x.at - y.at);
}

/** "Second 50 of the 100 free or 200 free": one split, either event. An event with a race time of its own stays a separate choice. */
function shareSplit(q, want, p, after) {
  const { wants } = q;
  for (;;) {
    const i = wants.indexOf(want);
    const other = wants[after ? i + 1 : i - 1];
    const [a, b] = after ? [want, other] : [other, want];
    if (!other || other.bound || (a.bound && !after) || !linked(q, OR, a.end, b.at) || a.events[0].endsWith('-leg') !== b.events[0].endsWith('-leg')) return;
    const time = after && timeAfter(q, other);
    if (time && !isPartTime(q, time, other.events, p)) return;
    Object.assign(want, { events: [...new Set([...a.events, ...b.events])], at: a.at, end: b.end, from: Math.min(a.from, b.from), to: Math.max(a.to, b.to) });
    wants.splice(wants.indexOf(other), 1);
  }
}

/** Gives each part of a race to an event. */
function giveSplits(q) {
  const { course, original, portions, times, unread, wants } = q;
  for (const p of portions) {
    const next = wants.find((w) => w.at >= p.to);
    const near = next && linked(q, /^\s*(?:splits?\s*)?(?:(?:of|in|on|for|from|during)\s+)?(?:(?:the|their|her|his|an?)\s+)?$/i, p.to, next.at);
    const want = near ? next : wants.filter((w) => w.end <= p.from).at(-1) ?? next;
    const what = original.slice(p.from, p.to).trim();
    if (want) shareSplit(q, want, p, Boolean(near));
    if (near && p.under === null && p.atLeast === null) {
      // "Second 50 of the 100 free and 100 fly under 26"
      const also = wants[wants.indexOf(want) + 1];
      const time = also && !also.bound && linked(q, AND, want.end, also.at) && timeAfter(q, also);
      if (time && isPartTime(q, time, also.events, p)) {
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
    const both = last?.splits.length && !want.bound && !timeAfter(q, want) && last.to === last.end
      && last.splits.every((p) => p.under || p.atLeast) && linked(q, AND, last.end, want.at)
      && want.events.some((e) => last.splits.every((p) => lapsOf(`${e}-${course}`, p)));
    if (both) Object.assign(want, { bound: true, splits: structuredClone(last.splits) });
  }
}

/** Gives each remaining time to an event, or says why it fits none. */
function giveTimes(q) {
  const { course, original, store, times, unread, wants } = q;
  for (const time of times) {
    const next = wants.find((w) => w.at >= time.end);
    const before = wants.filter((w) => w.end <= time.at + 1).at(-1);
    const link = next && original.slice(time.end, next.at);
    const nextIsClose = next && next.under === null && next.atLeast === null && /^\s*(?:(?:in|for|on) )?(?:the |a |her |his |their )?\s*$/i.test(link);
    const inside = wants.find((w) => w.at <= time.at && w.end >= time.end); // "breast leg under 27 on the medley relay"
    // "100 free under 48 50 free under 21": the 50 has a time of its own, so 48 belongs to the 100.
    const beforeNeedsIt = before && before.under === null && before.atLeast === null && timeAfter(q, before) === time && next && timeAfter(q, next);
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
    if (want.splits.length && isPartTime(q, time, want.events, want.splits.at(-1))) {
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
}

/** "Breaststrokers or butterflyers" and "100 free under 50 or 200 free under 1:50" are choices; "and" means both. */
function joinChoices({ original, wants }) {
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
  return joined.filter((w) => w.bound || w.or.length || !joined.some((o) => o.bound && !o.or.length && o.events.every((e) => w.events.includes(e))));
}

/** Turns everything read about races into the search's `wants`. */
export function matchEvents(q) {
  const { course, drop, events, filters: f, final, finish, since, store, unread } = q;
  // from and to cover the event and its time; or holds other ways to meet the same requirement.
  q.wants = events.map((e) => ({ ...e, from: e.at, to: e.end, under: null, atLeast: null, bound: false, splits: [], or: [] }));
  timePortions(q);
  giveSplits(q);
  giveTimes(q);
  const asFilter = (w) => ({
    events: [...new Set(w.events)].map((e) => `${e}-${course}`), under: w.under, atLeast: w.atLeast,
    final: null, drop: null, finish: null, relay: w.relay ?? null, splits: w.splits, or: w.or.map(asFilter),
  });
  f.wants = joinChoices(q).map(asFilter);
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
}
