// The checked search request. Both question readers fill this in; only this file searches.

import {
  classRank, finalFor, finishRank, lapsOf, lineOf, linesOf, makeLine, partTime, scoreOf,
} from './data.js';
import { clock, day, eventName, fullName, height, parseEvent, people, seconds } from './format.js';

const LIMITS = { min: 1, usual: 10, max: 50 };
export const SORTS = ['time', 'drop', 'score', 'gpa', 'finish'];
export const EMPTY = {
  gender: null, grads: [], states: [], team: null, name: null, committed: null, gpaMin: null, major: null,
  heightMin: null, heightMax: null, wants: [], scoringEvents: null, needs: false, similarTo: null, sort: null, limit: null,
};

const oneOf = (value, allowed) => (allowed.includes(value) ? value : null);
const list = (value) => (Array.isArray(value) ? value : value === null || value === undefined ? [] : [value]);
const number = (value, low, high) => (typeof value === 'number' && value >= low && value <= high ? value : null);
const text = (value) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 60) : null);

const known = (store, event) => store.events.includes(event) || store.legEvents.includes(event);

function cleanSplit(split, events) {
  const out = {
    which: split?.which === 'last' ? 'last' : number(split?.which, 1, 33),
    size: oneOf(split?.size, ['half', 'im leg']) ?? number(split?.size, 50, 1000),
    under: number(split?.under, 1000, 200000), atLeast: number(split?.atLeast, 1000, 200000),
  };
  const whole = [out.which, out.size].every((v) => typeof v === 'string' || Number.isInteger(v));
  return whole && events.some((e) => lapsOf(e, out)) ? out : null;
}

/** Whether any of these events can be swum on this kind of relay. */
const fitsRelay = (relay, events) => events.some((e) => e.includes(relay === 'free' ? '-free-leg' : '-leg'));

function cleanWant(want, store, nested = false) {
  const events = [...new Set(list(want?.events))].filter((e) => known(store, e));
  const splits = list(want?.splits).slice(0, 4).map((s) => cleanSplit(s, events));
  const out = {
    events,
    under: number(want?.under, 1000, 200000), atLeast: number(want?.atLeast, 1000, 200000),
    final: oneOf(want?.final, ['A', 'B', 'C']),
    drop: want?.drop ? {
      since: oneOf(want.drop.since, ['season', 'year', 'career']) ?? 'season',
      seconds: number(want.drop.seconds, 0.01, 200), percent: number(want.drop.percent, 0.1, 50),
    } : null,
    finish: oneOf(want?.finish, ['strong', 'fast start']),
    relay: oneOf(want?.relay, ['free', 'medley']),
    splits: splits.filter(Boolean),
    or: nested ? [] : list(want?.or).slice(0, 5).map((w) => cleanWant(w, store, true)).filter(Boolean),
  };
  // An event or split we don't have must not turn into a wider search.
  const unusable = splits.includes(null) || (out.relay && !fitsRelay(out.relay, events)) || (!events.length && (list(want?.events).length > 0 || !(out.final || out.drop || out.finish)));
  if (unusable) return out.or.length ? { ...out.or[0], or: out.or.slice(1) } : null;
  return out;
}
/** Requirements clean() leaves out, so the page can say so: events not in the data, splits an event doesn't have, and times with no event. */
export const droppedWants = (raw, store) => list(raw?.wants).flatMap((w) => [w, ...list(w?.or)]).flatMap((w) => {
  const events = list(w?.events);
  if (list(w?.splits).some((s) => !cleanSplit(s, events.filter((e) => known(store, e))))) return ['a split that event does not have'];
  if (w?.relay && !fitsRelay(w.relay, events.filter((e) => known(store, e)))) return ['a relay with no matching leg'];
  if (events.length) return events.filter((e) => !known(store, e)).map((e) => String(e).slice(0, 40));
  return (w?.under || w?.atLeast) && !cleanWant({ ...w, or: [] }, store) ? ['a time with no event'] : [];
});

/** Keep only fields and values we recognise, whoever filled them in. */
export function clean(raw, store) {
  const wants = list(raw?.wants).slice(0, 6).map((want) => cleanWant(want, store)).filter(Boolean);
  return {
    gender: oneOf(raw?.gender, ['M', 'F']),
    grads: [...new Set(list(raw?.grads))].filter((y) => Number.isInteger(y) && y > 2020 && y < 2040).sort(),
    states: [...new Set(list(raw?.states))].filter((s) => /^[A-Z]{2}$/.test(s)),
    team: text(raw?.team), name: text(raw?.name), major: oneOf(raw?.major, [...new Set(store.swimmers.map((s) => s.major))]),
    committed: typeof raw?.committed === 'boolean' ? raw.committed : null,
    gpaMin: number(raw?.gpaMin, 0, 4), heightMin: number(raw?.heightMin, 120, 230), heightMax: number(raw?.heightMax, 120, 230),
    wants, scoringEvents: number(raw?.scoringEvents, 1, 13), needs: raw?.needs === true, similarTo: text(raw?.similarTo),
    sort: oneOf(raw?.sort, SORTS), limit: raw?.limit ? Math.min(LIMITS.max, Math.max(LIMITS.min, Math.round(raw.limit) || LIMITS.usual)) : null,
  };
}
export const isEmpty = (f) => Object.entries(f).every(([key, v]) =>
  key === 'limit' || v === null || (key === 'needs' && !v) || (Array.isArray(v) && !v.length));

const matchesWords = (name, words) => words.toLowerCase().split(/\s+/).every((w) => name.toLowerCase().includes(w));
export const findSwimmers = (store, name) => store.swimmers.filter((s) => matchesWords(fullName(s), name));
export function findTeams(store, name) {
  const exact = store.teams.filter((t) => t.name.toLowerCase() === name.toLowerCase());
  return exact.length ? exact : store.teams.filter((t) => matchesWords(t.name, name));
}

/** The line plus its best race that meets the time limits and every split limit at once, or null. */
function withSplits(line, want) {
  let found = null;
  for (const swim of line.swims) {
    if ((want.under && swim.time >= want.under) || (want.atLeast && swim.time < want.atLeast)) continue;
    const parts = want.splits.map((split) => ({ name: partName(split), time: partTime(swim, split) }));
    if (parts.some(({ time }, i) => !time || (want.splits[i].under && time >= want.splits[i].under)
      || (want.splits[i].atLeast && time < want.splits[i].atLeast))) continue;
    const time = parts.reduce((sum, p) => sum + p.time, 0);
    if (!found || time < found.time) found = { swim, time, name: parts.map((p) => p.name).join(' and '), parts };
  }
  return found && { ...line, split: found };
}

/** Only the legs swum on one kind of relay: a 50 free can be on a free relay or end a medley relay. */
function onRelay(store, line, relay) {
  if (!relay || !line.event.includes('-leg')) return line;
  const legs = line.swims.filter((s) => s.relay?.includes(`-${relay}-relay`));
  return legs.length ? makeLine(store, line.event, legs) : null;
}

/** Every line that satisfies one want, leaving its alternatives aside. */
function matching(store, swimmer, want) {
  const lines = want.events.length
    ? want.events.map((e) => lineOf(store, swimmer, e)).filter(Boolean).map((line) => onRelay(store, line, want.relay)).filter(Boolean)
    : linesOf(store, swimmer);
  const timed = want.splits?.length ? lines.map((line) => withSplits(line, want)).filter(Boolean)
    : lines.filter(({ best }) => !(want.under && best.time >= want.under) && !(want.atLeast && best.time < want.atLeast));
  return timed.filter((line) => {
    const { best } = line;
    if (want.final) {
      const final = finalFor(store, line.event, swimmer.g, best.time);
      if (!final || final > want.final) return false;
    }
    if (want.drop) {
      const dropped = line.drop[want.drop.since];
      if (dropped <= 0) return false;
      if (want.drop.seconds && dropped < want.drop.seconds * 100) return false;
      if (want.drop.percent && dropPercent(line, want.drop.since) < want.drop.percent) return false;
    }
    if (want.finish) {
      const rank = finishRank(store, line);
      if (rank === null || (want.finish === 'strong' ? rank < 75 : rank > 25)) return false;
    }
    return true;
  });
}
/** The line that best satisfies a want or one of its alternatives, or null when none does. */
function satisfy(store, swimmer, want, byDrop) {
  const lines = [want, ...(want.or ?? [])].flatMap((w) => matching(store, swimmer, w));
  const value = byDrop ? (l) => dropPercent(l, want.drop?.since ?? 'season') : (l) => l.points;
  return lines.sort((a, b) => value(b) - value(a))[0] ?? null;
}
export const dropPercent = (line, since) => (100 * line.drop[since]) / (line.best.time + line.drop[since]);

export const scoringLines = (store, swimmer) =>
  linesOf(store, swimmer).filter((l) => finalFor(store, l.event, swimmer.g, l.best.time));

/** 0 means the same strengths. Compares points across the college events both swimmers race. */
function difference(store, a, b) {
  const mine = new Map(linesOf(store, a).map((l) => [l.event, l.points]));
  const shared = linesOf(store, b).filter((l) => l.event.endsWith('Y') && mine.has(l.event)).slice(0, 5);
  if (shared.length < 3) return Infinity;
  return shared.reduce((sum, l) => sum + Math.abs(l.points - mine.get(l.event)), 0) / shared.length;
}

export function search(store, f) {
  const sort = f.sort ?? defaultSort(f);
  const target = f.similarTo ? findSwimmers(store, f.similarTo)[0] : null;
  const teams = f.team ? new Set(findTeams(store, f.team).map((t) => t.id)) : null;
  const found = [];
  for (const s of store.swimmers) {
    if (f.gender && s.g !== f.gender) continue;
    if (f.grads.length && !f.grads.includes(s.grad)) continue;
    if (f.states.length && !f.states.includes(s.state)) continue;
    if (teams && !teams.has(s.club) && !teams.has(s.hs)) continue;
    if (f.name && !matchesWords(fullName(s), f.name)) continue;
    if (f.committed !== null && Boolean(s.commit) !== f.committed) continue;
    if (f.gpaMin && s.gpa < f.gpaMin) continue;
    if (f.major && s.major !== f.major) continue;
    if (f.heightMin && s.cm < f.heightMin) continue;
    if (f.heightMax && s.cm > f.heightMax) continue;
    if (f.scoringEvents && scoringLines(store, s).length < f.scoringEvents) continue;
    if (f.similarTo && (!target || s === target || s.g !== target.g)) continue;

    if (f.needs && !store.gaps[s.g].length) continue; // an empty list of events would mean any event
    const wants = f.needs ? [...f.wants, { events: store.gaps[s.g], final: 'C' }] : f.wants;
    const matches = wants.map((want) => satisfy(store, s, want, sort === 'drop'));
    if (matches.includes(null)) continue;
    if (!matches.length) {
      const best = linesOf(store, s)[0];
      if (best) matches.push(best);
    }
    found.push({ swimmer: s, matches, wants, distance: target ? difference(store, target, s) : 0 });
  }
  const since = f.wants.find((w) => w.drop)?.drop.since ?? 'season';
  const average = (row, value) => row.matches.reduce((sum, l) => sum + value(l), 0) / Math.max(1, row.matches.length);
  const timeOf = (row) => row.matches[0].split?.time ?? row.matches[0].best.time;
  const by = {
    time: (a, b) => timeOf(a) - timeOf(b),
    drop: (a, b) => Math.max(...b.matches.map((l) => dropPercent(l, since))) - Math.max(...a.matches.map((l) => dropPercent(l, since))),
    score: (a, b) => scoreOf(store, b.swimmer) - scoreOf(store, a.swimmer),
    points: (a, b) => average(b, (l) => l.points) - average(a, (l) => l.points),
    gpa: (a, b) => b.swimmer.gpa - a.swimmer.gpa,
    finish: (a, b) => average(b, (l) => finishRank(store, l) ?? 0) - average(a, (l) => finishRank(store, l) ?? 0),
    similar: (a, b) => a.distance - b.distance,
  }[sort];
  found.sort((a, b) => by(a, b) || a.swimmer.id - b.swimmer.id);
  // Everyone is a little similar, so only the closest 25 count as an answer.
  const rows = target ? found.filter((r) => r.distance !== Infinity).slice(0, 25) : found;
  return { rows, sort, since };
}

/** The one event the whole search is about, if there is one. */
export const singleEvent = (f) =>
  (!f.needs && f.wants.length === 1 && f.wants[0].events.length === 1 && !f.wants[0].or.length ? f.wants[0].events[0] : null);

function defaultSort(f) {
  if (f.similarTo) return 'similar';
  if (f.needs || (f.wants.length && !f.wants.some((w) => w.drop))) {
    return singleEvent(f) ? 'time' : 'points';
  }
  return f.wants.some((w) => w.drop) ? 'drop' : 'score';
}

export const SORT_TEXT = {
  time: 'fastest first', drop: 'biggest drop first', score: 'highest recruit score first', points: 'strongest times first',
  gpa: 'highest GPA first', finish: 'strongest finish first', similar: 'closest match first',
};
const SINCE_TEXT = { season: 'this season', year: 'in the last 12 months', career: 'since their first season here' };

const eventList = (events) => {
  if (!events.length) return 'any event';
  const course = events.every((e) => e.endsWith('L')) ? ' LCM' : '';
  return events.map((e) => eventName(e, !course)).join(' or ') + course;
};
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
/** "second 50", "last 100", "first half" or "breast leg" */
export function partName({ which, size }) {
  if (size === 'im leg') return `${['fly', 'back', 'breast', 'free'][which - 1] ?? 'free'} leg`;
  const place = which === 'last' ? 'last' : ORDINALS[which - 1] ?? `number ${which}`;
  return `${place} ${size}`;
}
function limitText({ under, atLeast }) {
  // "1:45 or faster" is stored as under 1:45.01.
  const fast = under && (under % 10 === 1 ? `${clock(under - 1)} or faster` : `under ${clock(under)}`);
  if (atLeast && under) return `from ${clock(atLeast)} to ${fast}`;
  if (under) return fast;
  return atLeast ? `${clock(atLeast)} or slower` : null;
}
export function describeWant(want) {
  const pieces = [eventList(want.events)];
  // Only a free leg can be on either kind of relay, so only there does the kind need saying.
  const freeLegs = want.relay ? want.events.filter((e) => e.includes('-free-leg')) : [];
  if (freeLegs.length) pieces.push(freeLegs.map((e) => `${4 * parseEvent(e).distance} ${want.relay} relay`).join(' or '));
  if (limitText(want)) pieces.push(limitText(want));
  for (const split of want.splits) pieces.push([partName(split), limitText(split)].filter(Boolean).join(' '));
  if (want.final) pieces.push(want.final === 'C' ? 'scores at our conference meet' : `makes our conference ${want.final} final`);
  if (want.drop) {
    const size = want.drop.seconds ? ` at least ${seconds(want.drop.seconds * 100)} s` : want.drop.percent ? ` at least ${want.drop.percent}%` : ' time';
    pieces.push(`dropped${size} ${SINCE_TEXT[want.drop.since]}`);
  }
  if (want.finish) pieces.push(want.finish === 'strong' ? 'finishes strong (top quarter)' : 'starts fast and fades (top quarter)');
  return [pieces.join(', '), ...want.or.map(describeWant)].join('; or ');
}

/** One removable chip per filter: its words, and the filters without it. */
export function chips(f, store) {
  const out = [];
  const add = (words, without) => out.push({ words, without: { ...f, ...without } });
  if (f.gender) add(people(f.gender)[0].toUpperCase() + people(f.gender).slice(1), { gender: null });
  if (f.grads.length) add(`Class of ${f.grads.join(' or ')}`, { grads: [] });
  if (f.states.length) add(f.states.join(', '), { states: [] });
  f.wants.forEach((want, i) => add(describeWant(want), { wants: f.wants.filter((_, j) => j !== i) }));
  if (f.needs) add('Scores in an event where we have a gap', { needs: false });
  if (f.scoringEvents) add(`Would score in ${f.scoringEvents} or more events`, { scoringEvents: null });
  if (f.similarTo) {
    const target = findSwimmers(store, f.similarTo)[0];
    add(`Similar to ${target ? fullName(target) : f.similarTo}`, { similarTo: null });
  }
  if (f.team) add(`Team: ${f.team}`, { team: null });
  if (f.name) add(`Name: ${f.name}`, { name: null });
  if (f.committed !== null) add(f.committed ? 'Committed' : 'Uncommitted', { committed: null });
  if (f.gpaMin) add(`GPA ${f.gpaMin.toFixed(2).replace(/0$/, '')} or higher`, { gpaMin: null });
  if (f.major) add(`Interested in ${f.major.toLowerCase()}`, { major: null });
  if (f.heightMin) add(`${height(f.heightMin)} or taller`, { heightMin: null });
  if (f.heightMax) add(`${height(f.heightMax)} or shorter`, { heightMax: null });
  return out;
}

/** The short reason under each time in the results. */
export function reason(store, line, want, since) {
  if (line.split) {
    const { swim, parts } = line.split;
    return `${parts.map((p) => `${clock(p.time)} ${p.name}`).join(', ')} in a ${clock(swim.time)} on ${day(swim.date)}`;
  }
  if (line.best.relay) return `${line.best.leg ? 'rolling start' : 'led off'}, ${eventName(line.best.relay)}`;
  const notes = [];
  if (line.drop[since] > 0) notes.push(`dropped ${seconds(line.drop[since])} s ${SINCE_TEXT[since]}`);
  if (want?.finish) {
    const rank = finishRank(store, line);
    notes.push(want.finish === 'strong' ? `finishes better than ${rank}%` : `starts faster than ${100 - rank}%`);
  }
  const final = finalFor(store, line.event, line.best.swimmer.g, line.best.time);
  if (final) notes.push(`${final} final time`);
  if (!notes.length) {
    const rank = classRank(store, line);
    if (rank >= 50) notes.push(`faster than ${rank}% of their class`);
  }
  return notes.slice(0, 2).join(', ');
}
