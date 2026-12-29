import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  automaticLineup, cleanLineup, makeScenario, meetsFor, placings, refusal, relayLegs, scoreMeet, suggestions, whatChanged, withRecruits,
} from '../app/whatif.js';
import { store } from './helpers.js';

const FREE = '50-free-Y';
const FLY = '100-fly-Y';
const RELAY = '200-free-relay-Y';
const MEDLEY = '200-medley-relay-Y';

// ---------- a small league with answers worked out by hand ----------

const byId = (list) => new Map(list.map((item) => [item.id, item]));
const person = (id, team, year, free, g = 'M') => ({
  id, first: 'Swimmer', last: String(id), g, year, team, fifties: { free, back: free + 300, breast: free + 600, fly: free + 200 },
});
const swimmers = [
  person(11, 1, 'SR', 2000), person(12, 1, 'JR', 2100), person(13, 1, 'SO', 2200), person(14, 1, 'FR', 2300), person(15, 1, 'FR', 2400),
  person(21, 2, 'SR', 2000), person(22, 2, 'JR', 2100), person(23, 2, 'SO', 2200), person(24, 2, 'FR', 2300), person(25, 2, 'FR', 2400),
  person(31, 3, 'JR', 2150), person(19, 1, 'JR', 2500, 'F'),
];
const rules = { individual: 2, total: 3, perEvent: null, points: [9, 4, 3, 2, 1], relayPoints: [11, 4, 2] };
const league = {
  events: [FREE, FLY],
  swimmerById: byId([{ id: 1, first: 'Fast', last: 'Recruit', g: 'M', grad: 2026 }, { id: 2, first: 'Other', last: 'Recruit', g: 'F', grad: 2026 }]),
  lines: new Map([[1, new Map(Object.entries({ [FREE]: 2100, '50-back-Y': 2350, '100-free-Y': 4600 }).map(([event, time]) => [event, { event, points: 1, best: { time } }]))]]),
  college: {
    teamById: byId([1, 2, 3].map((id) => ({ id, name: `Team ${id}` }))),
    swimmers, swimmerById: byId(swimmers),
    meetById: byId([{ id: 7, teams: [1, 2, 3], rules }]),
    bests: new Map([[11, { [FREE]: 2000 }], [12, { [FREE]: 2090, [FLY]: 5000 }], [13, { [FREE]: 2210 }], [22, { [FREE]: 2100 }]]),
    results: [
      [7, 11, FREE, 2000], [7, 12, FREE, 2110], [7, 21, FREE, 2050], [7, 22, FREE, 2100], [7, 31, FREE, 2210],
      [7, 22, FLY, 5100], [7, 31, FLY, 5000], [7, 19, FREE, 2500], [8, 23, FREE, 1000],
    ],
    relays: [
      [7, 1, 'M', RELAY, [11, 12, 13, 14], [2000, 2050, 2150, 2250]],
      [7, 2, 'M', RELAY, [22, 21, 23, 24], [2110, 1950, 2160, 2260]],
      [7, 2, 'M', MEDLEY, [22, 23, 24, 25], [2400, 2800, 2500, 2400]],
    ],
  },
};
const small = (seniors = false) => makeScenario(league, { team: 1, gender: 'M', meet: 7, seniors });
const lineup = (events = {}, relays = {}) => ({ events, relays });
const places = (field) => field.map((e) => [e.id ?? e.team, e.place, e.points]);

test('own swimmers use their time at the meet, or else their season best', () => {
  const { squad } = small();
  assert.deepEqual(squad.map((s) => s.id), [12, 13, 14, 15]);
  assert.deepEqual(squad[0].times, { [FREE]: 2110, [FLY]: 5000 });
  assert.deepEqual(squad[1].times, { [FREE]: 2210 });
  assert.deepEqual(squad[1].legs, { '50-free': 2200, '50-back': 2500, '50-breast': 2800, '50-fly': 2400 });
});

test('without seniors their swims go and everyone below moves up', () => {
  assert.deepEqual(places(scoreMeet(small(true), lineup()).events[FREE]), [[21, 1, 9], [22, 2, 4], [31, 3, 3]]);
  assert.deepEqual(places(scoreMeet(small(), lineup()).events[FREE]), [[22, 1, 9], [31, 2, 4]]);
});

test('ties share the place and split the points', () => {
  // 22 wins the 50 in 21.00 and 12 is second. 13 ties 31 for third: (3 + 2) / 2.
  const free = scoreMeet(small(), lineup({ [FREE]: [13, 12] })).events[FREE];
  assert.deepEqual(places(free), [[22, 1, 9], [12, 2, 4], [13, 3, 2.5], [31, 3, 2.5]].sort((a, b) => a[1] - b[1] || (a[0] === 13 ? -1 : 0)));
  // 12 ties 31 for first in the 100 fly: (9 + 4) / 2.
  const fly = scoreMeet(small(), lineup({ [FLY]: [12] })).events[FLY];
  assert.deepEqual(places(fly), [[12, 1, 6.5], [31, 1, 6.5], [22, 3, 3]]);
});

test('relay legs are fifties, less 45 hundredths after the first', () => {
  const { relays } = scoreMeet(small(), lineup({}, { [RELAY]: [12, 13, 14, 15], [MEDLEY]: [15, 14, 13, 12] }));
  const time = (event) => relays[event].find((r) => r.team === 1).time;
  assert.equal(time(RELAY), 2100 + 2155 + 2255 + 2355);
  assert.equal(time(MEDLEY), 2700 + 2855 + 2355 + 2055);
  assert.deepEqual(relays[RELAY].find((r) => r.team === 2).members[0], { id: 22, name: 'Swimmer 22' });
});

test('a relay with an empty leg scores nothing', () => {
  const score = scoreMeet(small(), lineup({}, { [RELAY]: [12, 13, null, 15] }));
  assert.equal(score.points, 0);
  assert.deepEqual(places(score.relays[RELAY]), [[2, 1, 11]]);
});

test('a rival relay that loses a senior takes the fastest swimmer left', () => {
  // 21 swam the second leg, so 25 takes it with a rolling start: 2400 - 45.
  const [relay] = small().rivalRelays[RELAY];
  assert.deepEqual(relay.members.map((m) => m.id), [22, 25, 23, 24]);
  assert.equal(relay.time, 2110 + 2355 + 2160 + 2260);
  assert.equal(small(true).rivalRelays[RELAY][0].time, 2110 + 1950 + 2160 + 2260);
});

test('a rival at the limit of events is not asked to swim another relay', () => {
  const { college } = league;
  const withLimit = (total) => makeScenario({
    ...league,
    college: {
      ...college, swimmers: [...swimmers, person(26, 2, 'FR', 2600)],
      meetById: byId([{ id: 7, teams: [1, 2, 3], rules: { ...rules, total } }]),
      results: [[7, 22, FREE, 2100]],
      relays: [
        [7, 2, 'M', RELAY, [22, 21, 23, 24], [2110, 1950, 2160, 2260]],
        [7, 2, 'M', MEDLEY, [22, 23, 24, 21], [2400, 2800, 2500, 1900]],
      ],
    },
  }, { team: 1, gender: 'M', meet: 7, seniors: false }).rivalRelays;
  const members = (relays) => [RELAY, MEDLEY].map((event) => relays[event].map((r) => r.members.map((m) => m.id)));
  assert.deepEqual(members(withLimit(2)), [[[22, 25, 23, 24]], [[22, 23, 24, 25]]]);
  // With one event each, 25 is used up by the first relay, so 26 swims the second.
  assert.deepEqual(members(withLimit(1)), [[[22, 25, 23, 24]], [[22, 23, 24, 26]]]);
  assert.equal(withLimit(1)[MEDLEY][0].time, 2400 + 2800 + 2500 + 2555);
});

test('relay legs are named by distance and stroke', () => {
  assert.deepEqual(relayLegs('400-medley-relay-Y'), ['100-back', '100-breast', '100-fly', '100-free']);
  assert.deepEqual(relayLegs('800-free-relay-Y'), ['200-free', '200-free', '200-free', '200-free']);
});

test('standings count events and relays for every team', () => {
  const score = scoreMeet(small(), lineup({ [FREE]: [12], [FLY]: [12] }, { [RELAY]: [12, 13, 14, 15] }));
  // Team 1: 4 + 6.5 + 11 (88.65 beats 88.85). Team 2: 9 + 3 + 4 + 11. Team 3: 3 + 6.5.
  assert.deepEqual(score.standings.map((t) => [t.team, t.points, t.place]), [[2, 27, 1], [1, 21.5, 2], [3, 9.5, 3]]);
  assert.deepEqual([score.points, score.place], [21.5, 2]);
});

test('level teams share a place', () => {
  assert.deepEqual(scoreMeet({ ...small(), rivals: { [FREE]: [], [FLY]: [] }, rivalRelays: { [RELAY]: [], [MEDLEY]: [] } }, lineup())
    .standings.map((t) => t.place), [1, 1, 1]);
});

test('recruits join with their best times, once, and only in their own meet', () => {
  const recruits = withRecruits(small(), league, [1, 1, 2, 99]).squad.filter((s) => s.recruit);
  assert.deepEqual(recruits, [{
    id: 1, name: 'Fast Recruit', recruit: true, year: 2026, times: { [FREE]: 2100 }, legs: { '50-free': 2100, '50-back': 2350 },
  }]);
});

test('placings score each event as if the recruit alone were added', () => {
  const scenario = withRecruits(small(), league, [1]);
  const recruit = scenario.squad.at(-1);
  const tiedForFirst = [{ event: FREE, time: 2100, place: 1, points: 6.5 }];
  assert.deepEqual(placings(scenario, lineup({ [FREE]: [12] }), recruit), tiedForFirst);
  assert.deepEqual(placings(scenario, lineup({ [FREE]: [12, 1] }), recruit), tiedForFirst);
  assert.deepEqual(suggestions(scenario, lineup(), [recruit], 5), [{ recruit, points: 6.5, best: tiedForFirst }]);
});

test('a recruit can push a teammate down', () => {
  const scenario = withRecruits(small(), league, [1]);
  // 12 falls from second (4) to third (3). 13 was level with 31 for third (2.5) and is now level for fourth (1.5).
  const changes = whatChanged(lineup({ [FREE]: [12, 13] }), lineup({ [FREE]: [12, 13, 1] }), scenario);
  assert.deepEqual(changes.map((c) => [c.id, c.recruit, c.before, c.after]), [
    [1, true, { events: [], points: 0 }, { events: [FREE], points: 6.5 }],
    [12, false, { events: [FREE], points: 4 }, { events: [FREE], points: 3 }],
    [13, false, { events: [FREE], points: 2.5 }, { events: [FREE], points: 1.5 }],
  ]);
  assert.deepEqual(whatChanged(lineup({ [FREE]: [12] }), lineup({ [FREE]: [12] }), scenario), []);
});

test('refusal says why', () => {
  const scenario = small();
  const has = lineup({ [FREE]: [12] }, { [RELAY]: [12, null, null, null], [MEDLEY]: [12, null, null, null] });
  assert.equal(refusal(scenario, has, 13, FREE), null);
  assert.equal(refusal(scenario, has, 13, RELAY, 0), null);
  assert.match(refusal(scenario, has, 99, FREE), /Not on this team/);
  assert.match(refusal(scenario, has, 12, '200-fly-Y'), /Not an event/);
  assert.match(refusal(scenario, has, 14, FREE), /No time/);
  assert.match(refusal(scenario, has, 12, FREE), /Already in this event/);
  assert.match(refusal(scenario, has, 12, RELAY, 2), /Already in this relay/);
  assert.match(refusal(scenario, has, 12, FLY), /Already in 3 events/);
  assert.match(refusal({ ...scenario, rules: { ...rules, individual: 1 } }, has, 12, FLY), /Already in 1 individual event/);
  assert.match(refusal({ ...scenario, rules: { ...rules, perEvent: 1 } }, has, 13, FREE), /Already 1 from this team/);
});

test('cleanLineup survives damaged saved data', () => {
  const scenario = small();
  const empty = lineup({ [FREE]: [], [FLY]: [] }, { [RELAY]: [null, null, null, null], [MEDLEY]: [null, null, null, null] });
  for (const bad of [undefined, null, 3, 'x', [], {}, { events: null, relays: 4 }, { events: { [FREE]: { 0: 12 } }, relays: { [RELAY]: 'abcd' } }]) {
    assert.deepEqual(cleanLineup(scenario, bad), empty);
  }
  const damaged = lineup(
    { [FREE]: [13, 13, '12', null, {}, 11, 19, 99, 12], [FLY]: [12, 13], constructor: [12] },
    { [RELAY]: [12, 12, 'x', 14, 15], [MEDLEY]: [19, 13] },
  );
  // 12 has a relay and then two events, the limit of three.
  assert.deepEqual(cleanLineup(scenario, damaged), lineup({ [FREE]: [13, 12], [FLY]: [12] }, { [RELAY]: [12, null, null, 14], [MEDLEY]: [null, 13, null, null] }));
  assert.deepEqual(automaticLineup(scenario, { 12: 'x', 13: null, y: [FREE] }), automaticLineup(scenario));
  assert.deepEqual(automaticLineup(scenario, null), automaticLineup(scenario));
});

// ---------- the automatic lineup against every possible lineup ----------

/** Repeatable numbers from 0 up to n. */
function sequence(seed) {
  let state = seed;
  return (n) => { state = (state * 48271) % 2147483647; return state % n; };
}

function randomCase(seed) {
  const next = sequence(seed);
  const events = [FREE, FLY, '100-back-Y'];
  const relay = seed % 2 ? RELAY : MEDLEY;
  const legs = ['50-back', '50-breast', '50-fly', '50-free'];
  return {
    team: 1, gender: 'M', meet: 1, teams: [{ team: 1, name: 'Us' }, { team: 2, name: 'Them' }], events, relays: [relay],
    rules: { individual: 2, total: 3, perEvent: seed % 4 < 2 ? 2 : null, points: [9, 4, 3, 2, 1], relayPoints: [11, 4, 2] },
    squad: [1, 2, 3, 4, 5].map((id) => ({
      id, name: `${id}`, recruit: false, year: 'FR',
      times: Object.fromEntries(events.filter(() => next(5)).map((event) => [event, 2000 + next(12)])),
      legs: Object.fromEntries(legs.map((leg) => [leg, 2000 + next(40)])),
    })),
    rivals: Object.fromEntries(events.map((event) => [event, [1, 2, 3, 4].map((id) => ({ id: 20 + id, name: '', team: 2, time: 2000 + next(12) }))])),
    rivalRelays: { [relay]: [0, 1].map(() => ({ team: 2, name: 'Them', members: [], time: 7890 + next(60) })) },
  };
}

const orders = (ids, n) => (n ? ids.flatMap((id) => orders(ids.filter((i) => i !== id), n - 1).map((rest) => [id, ...rest])) : [[]]);

/** The most points any lineup inside the rules can score. */
function mostPoints(scenario) {
  const { rules: limits, squad, events, relays: [relay] } = scenario;
  const ownPoints = events.map((event) => Array.from({ length: 32 }, (_, mask) => {
    const ids = squad.filter((s, i) => mask & (1 << i));
    if (ids.length > (limits.perEvent ?? 5) || ids.some((s) => !s.times[event])) return -Infinity;
    return scoreMeet(scenario, lineup({ [event]: ids.map((s) => s.id) })).points;
  }));
  const swimsFor = [[], ...orders([1, 2, 3, 4, 5], 4)].map((four) => [four, scoreMeet(scenario, lineup({}, { [relay]: four })).points]);
  let most = 0;
  for (let a = 0; a < 32; a++) for (let b = 0; b < 32; b++) for (let c = 0; c < 32; c++) {
    const entries = squad.map((_, i) => [a, b, c].filter((mask) => mask & (1 << i)).length);
    const points = ownPoints[0][a] + ownPoints[1][b] + ownPoints[2][c];
    if (points === -Infinity || entries.some((n) => n > limits.individual)) continue;
    for (const [four, relayPoints] of swimsFor) {
      if (points + relayPoints > most && four.every((id) => entries[id - 1] < limits.total)) most = points + relayPoints;
    }
  }
  return most;
}

test('the automatic lineup is the best of every possible lineup in small meets', () => {
  for (let seed = 1; seed <= 24; seed++) {
    const scenario = randomCase(seed);
    const auto = automaticLineup(scenario);
    assert.deepEqual(cleanLineup(scenario, auto), auto);
    assert.ok(Math.abs(scoreMeet(scenario, auto).points - mostPoints(scenario)) < 1e-6, `case ${seed}`);
  }
});

// ---------- the sample data ----------

const close = 1e-6;
const recruitIds = (gender) => store.swimmers.filter((s) => s.g === gender).map((s) => s.id);
const pointsOf = (scenario, pins) => scoreMeet(scenario, automaticLineup(scenario, pins)).points;
const meetOf = (team, kind) => meetsFor(store, team).find((m) => m.kind === kind).id;
const real = (team, gender, kind) => makeScenario(store, { team, gender, meet: meetOf(team, kind), seniors: false });
const top = (scenario, n) => suggestions(
  scenario, automaticLineup(scenario), withRecruits(scenario, store, recruitIds(scenario.gender)).squad.filter((s) => s.recruit), n,
).map((s) => s.recruit.id);
const cases = [[1, 'M', 'championship'], [1, 'F', 'dual'], [8, 'F', 'championship'], [8, 'M', 'dual'], [3, 'M', 'invitational']];

test('meets start with the championship, then the newest', () => {
  for (const { id } of store.college.teams) {
    const [first, ...rest] = meetsFor(store, id);
    assert.equal(first.kind, 'championship');
    assert.deepEqual(rest.map((m) => m.start), rest.map((m) => m.start).sort().reverse());
  }
});

test('with seniors and the entries really made, each rival has the swims it made', () => {
  const meet = meetOf(1, 'championship');
  const scenario = makeScenario(store, { team: 1, gender: 'M', meet, seniors: true });
  const rows = store.college.results.filter((r) => r[0] === meet && store.college.swimmerById.get(r[1]).g === 'M');
  const own = scenario.squad.map((s) => s.id);
  const entries = Object.fromEntries(scenario.events.map((event) => [event, rows.filter((r) => r[2] === event && own.includes(r[1])).map((r) => r[1])]));
  const { events } = scoreMeet(scenario, lineup(entries));
  for (const event of scenario.events) {
    assert.deepEqual(events[event].map((e) => e.time), rows.filter((r) => r[2] === event).map((r) => r[3]).sort((a, b) => a - b));
  }
});

for (const [team, gender, kind] of cases) {
  test(`no single add, move or swap improves the automatic lineup: team ${team} ${gender} ${kind}`, () => {
    const base = real(team, gender, kind);
    const scenario = withRecruits(base, store, top(base, 3));
    const auto = automaticLineup(scenario);
    assert.deepEqual(cleanLineup(scenario, auto), auto);

    const known = new Map();
    const worth = (event, ids) => {
      const key = `${event} ${[...ids].join()}`;
      const relay = scenario.relays.includes(event);
      const only = { ...scenario, events: relay ? [] : [event], relays: relay ? [event] : [] };
      if (!known.has(key)) known.set(key, scoreMeet(only, relay ? lineup({}, { [event]: ids }) : lineup({ [event]: ids })).points);
      return known.get(key);
    };
    const worse = (changes, what) => {
      const change = changes.reduce((n, [event, was, now]) => n + worth(event, now) - worth(event, was), 0);
      assert.ok(change <= close, `${what} adds ${change}`);
    };
    const swap = (ids, out, into) => ids.map((id) => (id === out ? into : id));
    const remove = (event, id) => ({ ...auto, events: { ...auto.events, [event]: auto.events[event].filter((other) => other !== id) } });

    for (const event of scenario.events) for (const { id } of scenario.squad) {
      const on = auto.events[event];
      if (!refusal(scenario, auto, id, event)) worse([[event, on, [...on, id]]], `adding ${id} to ${event}`);
      if (!on.includes(id)) continue;
      const left = remove(event, id);
      assert.ok(worth(event, on) - worth(event, left.events[event]) > close, `${id} adds nothing in ${event}`);
      for (const { id: into } of scenario.squad) {
        if (!refusal(scenario, left, into, event)) worse([[event, on, swap(on, id, into)]], `${into} for ${id} in ${event}`);
      }
      for (const other of scenario.events.filter((e) => e !== event)) {
        const there = auto.events[other];
        if (!refusal(scenario, left, id, other)) worse([[event, on, left.events[event]], [other, there, [...there, id]]], `moving ${id}`);
        for (const mate of there) {
          const both = { ...left, events: { ...left.events, [other]: there.filter((x) => x !== mate) } };
          if (mate === id || on.includes(mate) || there.includes(id) || refusal(scenario, both, mate, event) || refusal(scenario, both, id, other)) continue;
          worse([[event, on, swap(on, id, mate)], [other, there, swap(there, mate, id)]], `${id} and ${mate} trading`);
        }
      }
    }
    for (const relay of scenario.relays) for (const [leg, out] of auto.relays[relay].entries()) for (const { id } of scenario.squad) {
      if (!refusal(scenario, auto, id, relay, leg)) worse([[relay, auto.relays[relay], auto.relays[relay].with(leg, id)]], `${id} for ${out} in ${relay}`);
    }
  });
}

test('adding a recruit never lowers the automatic points', () => {
  for (const [team, gender, kind] of cases) {
    const base = real(team, gender, kind);
    const before = pointsOf(base);
    for (const id of recruitIds(gender).filter((_, i) => i % 4 === 0)) {
      assert.ok(pointsOf(withRecruits(base, store, [id])) >= before - close, `recruit ${id} at team ${team}`);
    }
    const ids = top(base, 6);
    const totals = ids.map((_, i) => pointsOf(withRecruits(base, store, ids.slice(0, i + 1))));
    assert.ok(totals.every((points, i) => points >= (i ? totals[i - 1] : before) - close), totals.join());
  }
});

test('listing the squad, events and relays in another order finds at most 2 more points', () => {
  // The first two are cases where a single search used to stop 8 or more points short.
  for (const [team, gender, kind] of [[11, 'M', 'invitational'], [2, 'F', 'championship'], ...cases]) {
    const scenario = real(team, gender, kind);
    const points = pointsOf(scenario);
    for (let turn = 1; turn < 6; turn++) {
      const turned = (list) => [...list.slice(turn), ...list.slice(0, turn)].reverse();
      const other = { ...scenario, squad: turned(scenario.squad), events: turned(scenario.events), relays: turned(scenario.relays) };
      assert.ok(pointsOf(other) <= points + 2 + close, `${team} ${gender} ${kind}: ${pointsOf(other)} against ${points}`);
    }
  }
});

test('a pinned recruit swims exactly the pinned events', () => {
  const base = real(1, 'F', 'championship');
  const [id, other] = top(base, 2);
  const scenario = withRecruits(base, store, [id, other]);
  const swims = (auto, who) => scenario.events.filter((event) => auto.events[event].includes(who));
  const possible = Object.keys(scenario.squad.find((s) => s.id === id).times);
  const slowest = possible.slice(-1);
  assert.deepEqual(swims(automaticLineup(scenario, { [id]: slowest }), id), slowest);
  assert.deepEqual(swims(automaticLineup(scenario, { [id]: [] }), id), []);
  assert.deepEqual(swims(automaticLineup(scenario, { [id]: [...possible, 'nonsense'] }), id), possible.slice(0, 3));
  const auto = automaticLineup(scenario, { [id]: slowest });
  assert.deepEqual(cleanLineup(scenario, auto), auto);
  assert.ok(scoreMeet(scenario, auto).points >= pointsOf(withRecruits(base, store, [id]), { [id]: slowest }) - close);
});

test('the same question always gets the same answer, quickly', () => {
  const base = real(1, 'M', 'championship');
  const scenario = withRecruits(base, store, top(base, 5));
  const everyone = withRecruits(base, store, recruitIds('M')).squad.filter((s) => s.recruit);
  const first = automaticLineup(scenario);
  const quickest = (work) => Math.min(...[1, 2, 3, 4, 5].map(() => { const start = performance.now(); work(); return performance.now() - start; }));
  assert.ok(quickest(() => assert.deepEqual(automaticLineup(scenario), first)) < 50);
  assert.ok(quickest(() => suggestions(scenario, first, everyone, 10)) < 100);
});
