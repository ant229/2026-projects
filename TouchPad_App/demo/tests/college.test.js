// The two college conferences behind What if. make_college.py invents them; docs/what-if.md describes them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finalFor, returningScorers, useTeam } from '../app/data.js';
import { makeScenario, meetsFor } from '../app/whatif.js';
import { store } from './helpers.js';

const { college } = store;
const { conferences, teams, swimmers, meets, results, relays, teamById, swimmerById, meetById, bests } = college;
const RELAY_LEGS = {
  '200-medley-relay-Y': ['50-back', '50-breast', '50-fly', '50-free'], '400-medley-relay-Y': ['100-back', '100-breast', '100-fly', '100-free'],
  '200-free-relay-Y': Array(4).fill('50-free'), '400-free-relay-Y': Array(4).fill('100-free'), '800-free-relay-Y': Array(4).fill('200-free'),
};
const sum = (list) => list.reduce((a, b) => a + b, 0);
const count = (keys) => keys.reduce((counts, key) => counts.set(key, (counts.get(key) ?? 0) + 1), new Map());
const most = (keys) => Math.max(...count(keys).values());
const fullName = (s) => `${s.first} ${s.last}`;
const hallam = (name) => bests.get(swimmers.find((s) => s.team === 1 && fullName(s) === name).id);
const championshipOf = (conference) => meets.find((m) => m.kind === 'championship' && m.conference === conference);

/** Points for each team of one gender. Tied times are too rare to matter here. */
function standings(meet, gender) {
  const swims = results.filter((r) => r[0] === meet.id).map(([, id, event, time]) => ({ ...swimmerById.get(id), event, time, points: meet.rules.points }));
  const squads = relays.filter((r) => r[0] === meet.id).map(([, team, g, event, , legs]) => ({ team, g, event, time: sum(legs), points: meet.rules.relayPoints }));
  const totals = new Map(meet.teams.map((id) => [id, 0]));
  for (const field of Map.groupBy([...swims, ...squads].filter((s) => s.g === gender), (s) => s.event).values()) {
    field.sort((a, b) => a.time - b.time).forEach((s, i) => totals.set(s.team, totals.get(s.team) + (s.points[i] ?? 0)));
  }
  return totals;
}

test('college: two conferences of six teams, 22 men and 22 women each', () => {
  assert.equal(college.season, 2025);
  assert.deepEqual(conferences.map((c) => c.id), [1, 2]);
  assert.equal(conferences[0].name, 'Keystone Coast Conference');
  assert.equal(teams[0].name, 'Hallam Valley University');
  for (const { id } of conferences) assert.equal(teams.filter((t) => t.conference === id).length, 6);
  for (const team of teams) for (const g of ['M', 'F']) {
    const squad = swimmers.filter((s) => s.team === team.id && s.g === g);
    assert.equal(squad.length, 22);
    assert.deepEqual([...new Set(squad.map((s) => s.year))].sort(), ['FR', 'JR', 'SO', 'SR']);
  }
  // Every college a recruit has committed to is a team here.
  for (const { commit } of store.swimmers) assert.ok(!commit || teams.some((t) => t.name === commit), commit);
});

test('college: ids and names are not shared', () => {
  assert.ok(swimmers.every((s) => s.id > 5000 && !store.swimmerById.has(s.id)));
  for (const [map, list] of [[teamById, teams], [swimmerById, swimmers], [meetById, meets]]) assert.equal(map.size, list.length);
  assert.equal(new Set(teams.map((t) => t.name)).size, 12);
  assert.equal(most([...swimmers.map(fullName), ...teams.map((t) => t.coach)]), 1);
  // Three of Hallam Valley's swimmers already had a recruit's name before there were other teams.
  const recruits = new Set(store.swimmers.map(fullName));
  assert.deepEqual(swimmers.filter((s) => recruits.has(fullName(s))).map(fullName), ['Victor Oyelarune', 'Grant Quintanello', 'Rafael Boatwrighte']);
});

test('college: the season has the right meets', () => {
  for (const { id } of conferences) {
    const own = meets.filter((m) => m.conference === id);
    assert.deepEqual(Object.fromEntries(count(own.map((m) => m.kind))), { championship: 1, invitational: 1, dual: 9 });
    for (const meet of own) {
      const [from, to] = { championship: ['2026-02-01', '2026-02-28'], invitational: ['2025-12-01', '2025-12-31'], dual: ['2025-10-01', '2026-01-31'] }[meet.kind];
      assert.ok(from <= meet.start && meet.start <= meet.end && meet.end <= to, meet.name);
      assert.equal(meet.teams.length, meet.kind === 'dual' ? 2 : 6);
      assert.ok(meet.teams.every((team) => teamById.get(team).conference === id));
    }
    const duals = own.filter((m) => m.kind === 'dual');
    assert.deepEqual([...count(duals.flatMap((m) => m.teams)).values()], Array(6).fill(3));
    assert.equal(most(duals.map((m) => [...m.teams].sort((a, b) => a - b).join())), 1); // never the same pair twice
  }
});

for (const meet of meets) {
  test(`college: rules are kept at the ${meet.start} ${meet.name}`, () => {
    const swims = results.filter((r) => r[0] === meet.id);
    const teamRelays = relays.filter((r) => r[0] === meet.id);
    const { individual, total, perEvent } = meet.rules;
    const has = (event) => swims.some((r) => r[2] === event);
    assert.deepEqual([has('1000-free-Y'), has('1650-free-Y'), has('400-im-Y')], meet.kind === 'dual' ? [true, false, false] : [false, true, true]);
    for (const [, id, event, time] of swims) {
      assert.ok(meet.teams.includes(swimmerById.get(id).team));
      assert.ok(store.events.includes(event) && Number.isInteger(time));
    }
    assert.equal(most(swims.map((r) => `${r[1]} ${r[2]}`)), 1);
    assert.ok(most(swims.map((r) => r[1])) <= individual);
    assert.ok(most([...swims.map((r) => r[1]), ...teamRelays.flatMap((r) => r[4])]) <= total);
    if (perEvent) assert.ok(most(swims.map((r) => `${swimmerById.get(r[1]).team} ${swimmerById.get(r[1]).g} ${r[2]}`)) <= perEvent);

    assert.equal(teamRelays.length, meet.teams.length * 2 * (meet.kind === 'dual' ? 2 : 5));
    assert.equal(most(teamRelays.map((r) => r.slice(1, 4).join())), 1);
    for (const [, team, g, event, members, legs] of teamRelays) {
      assert.ok(event in RELAY_LEGS && meet.teams.includes(team));
      assert.equal(new Set(members).size, 4);
      assert.ok(members.every((id) => swimmerById.get(id).team === team && swimmerById.get(id).g === g));
      assert.ok(legs.length === 4 && legs.every(Number.isInteger));
    }
  });
}

test('college: at least 24 swim every championship event', () => {
  for (const { id } of conferences) {
    const fields = count(results.filter((r) => r[0] === championshipOf(id).id).map((r) => `${swimmerById.get(r[1]).g} ${r[2]}`));
    assert.equal(fields.size, 26);
    assert.ok(Math.min(...fields.values()) >= 24);
  }
});

test('college: rested swims are the fastest, and duals the slowest', () => {
  const behind = { championship: [], invitational: [], dual: [] };
  for (const [meet, id, event, time] of results) if (event !== '1000-free-Y') behind[meetById.get(meet).kind].push(time / bests.get(id)[event] - 1);
  const [championship, invitational, dual] = Object.values(behind).map((list) => sum(list) / list.length);
  assert.ok(championship < invitational && invitational < dual && dual < 0.04);
});

test('college: without seniors, every team can still fill the championship relays', () => {
  const canFill = (legs, squad) => !legs.length || squad.some((s) => legs[0](s) && canFill(legs.slice(1), squad.filter((other) => other !== s)));
  for (const team of teams) for (const g of ['M', 'F']) {
    const squad = swimmers.filter((s) => s.team === team.id && s.g === g && s.year !== 'SR');
    for (const [relay, legs] of Object.entries(RELAY_LEGS)) {
      const hasTime = legs.map((leg) => (s) => (leg.startsWith('50-') ? s.fifties[leg.slice(3)] : bests.get(s.id)[`${leg}-Y`]) > 0);
      assert.ok(canFill(hasTime, squad), `${team.name} ${g} ${relay}`);
    }
  }
});

test('college: the standings are spread out, but no team is hopeless', () => {
  for (const { id } of conferences) for (const g of ['M', 'F']) {
    const points = [...standings(championshipOf(id), g).values()].sort((a, b) => b - a);
    assert.ok(points[0] > 1.3 * points[5] && points[5] > points[0] / 3, points.join());
  }
});

test("college: Hallam Valley's roster and the conference's scoring times are what they always were", () => {
  const { program, gaps } = store;
  assert.equal(`${program.name}, ${program.conference}`, 'Hallam Valley University, Keystone Coast Conference');
  assert.deepEqual(program.cuts.M['50-free-Y'], [2053, 2100, 2151]);
  assert.deepEqual(program.cuts.M['100-fly-Y'], [4863, 4975, 5096]);
  assert.deepEqual(program.cuts.F['200-free-Y'], [10911, 11162, 11433]);
  assert.deepEqual(program.cuts.F['1650-free-Y'], [100517, 102821, 105317]);
  assert.deepEqual([program.roster[0].name, program.roster[0].year, program.roster[43].name], ['Nolan Bellacourt', 'FR', 'Esme Gundersohn']);
  // The hardest to fit into a season: their slowest events, which no dual offers.
  assert.equal(hallam('Luca Nakasuji')['1650-free-Y'], 100483);
  assert.equal(hallam('Ivy Whitlocke-Rey')['1650-free-Y'], 107982);
  assert.equal(hallam('Grant Quintanello')['400-im-Y'], 25393);
  const scoring = (g) => sum(Object.keys(program.cuts[g]).map((event) => program.roster.filter((r) => r.g === g && finalFor(store, event, g, r.times[event])).length));
  assert.deepEqual([scoring('M'), scoring('F')], [45, 58]);
  assert.deepEqual(gaps, {
    M: ['100-fly-Y', '200-fly-Y', '200-im-Y', '400-im-Y'],
    F: ['100-back-Y', '200-back-Y', '100-fly-Y', '200-fly-Y'],
  });
});

test('college: any team can be the program', () => {
  for (const team of teams) {
    useTeam(store, team.id);
    const { program, gaps } = store;
    assert.deepEqual([program.name, program.conference], [team.name, conferences[team.conference - 1].name]);
    assert.equal(program.roster.length, 44);
    for (const g of ['M', 'F']) {
      assert.equal(Object.keys(program.cuts[g]).length, 13);
      for (const [event, [a, b, c]] of Object.entries(program.cuts[g])) {
        assert.ok(a < b && b < c);
        assert.equal(gaps[g].includes(event), returningScorers(program, g, event).length < 2);
      }
    }
  }
  useTeam(store, 1);
});

const python = spawnSync('python3', ['--version']).status === 0;
test('college: the generator gives exactly the files in data/, every time', { skip: !python && 'needs python3' }, () => {
  const folder = mkdtempSync(join(tmpdir(), 'touchpad-'));
  try {
    const script = 'import pathlib, sys, make_data; make_data.OUT = pathlib.Path(sys.argv[1]); make_data.main()';
    const { status, stderr } = spawnSync('python3', ['-B', '-c', script, folder], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
    assert.equal(status, 0, stderr);
    for (const name of ['core.json', 'swims.csv', 'relays.csv']) {
      assert.ok(readFileSync(join(folder, name)).equals(readFileSync(new URL(`../data/${name}`, import.meta.url))), name);
    }
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test('no rival loses a relay when the seniors are left out', () => {
  for (const { id } of store.college.teams) for (const gender of ['F', 'M']) for (const meet of meetsFor(store, id)) {
    const scenario = makeScenario(store, { team: id, gender, meet: meet.id, seniors: false });
    for (const relay of scenario.relays) assert.equal(scenario.rivalRelays[relay].length, meet.teams.length - 1);
  }
});
