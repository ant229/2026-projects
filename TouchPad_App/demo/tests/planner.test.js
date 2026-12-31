import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  available, changePlan, choose, classes, cleanPlan, eventsOf, followCoach, LIMIT, planOf, readPlan, starPlanned, starred, toggleStar,
} from '../app/planner.js';
import { clean, search } from '../app/filters.js';
import { readQuestion } from '../app/reader.js';
import { coachTeam, plans, setStar, shortlist } from '../app/saved.js';
import { whatifPage } from '../app/pages/whatif.js';
import { foundRecruits } from '../app/pages/add-recruit.js';
import { store } from './helpers.js';

const HALLAM = 1;
const WEXMOOR = 8;
const FREE = '200-free-Y';
const BACK = '200-back-Y';
const FLY = '200-fly-Y';

const [GRAD, NEXT] = classes(store);
const now = () => readPlan(store);
const change = (name, choice) => changePlan(store, name, choice);
/** Uncommitted recruits with times in all of these events. */
const recruits = (gender, ...events) => store.swimmers
  .filter((s) => s.g === gender && s.grad === GRAD && !s.commit && events.every((e) => store.lines.get(s.id)?.has(e))).map((s) => s.id);
const [ann, bea] = recruits('F', FREE, BACK, FLY);
const [cal] = recruits('M', FREE);

beforeEach(() => {
  for (const team of Object.keys(plans)) delete plans[team];
  for (const { id } of store.college.teams) {
    followCoach(store, id);
    for (const star of shortlist) setStar(star, false);
  }
  followCoach(store, HALLAM);
});

test('a new plan is the last championship without graduates, on every team', () => {
  for (const { id, conference } of store.college.teams) {
    followCoach(store, id);
    const { plan, meet, gender, before, after } = now();
    assert.deepEqual([meet.kind, meet.conference, plan.everyone, plan.manual, plan.recruits, gender], ['championship', conference, false, false, [], 'F']);
    assert.ok(before.scenario.squad.every((s) => ['FR', 'SO'].includes(s.year)));
    assert.deepEqual(after.standings, before.score.standings);
  }
});

test('a recruit committed to another college is refused, and one committed here is not', () => {
  const { id, g, commit } = store.swimmers.find((s) => s.commit && s.grad === GRAD);
  const offered = () => [
    cleanPlan(store, g, GRAD, { recruits: [id] }).recruits.includes(id),
    available(store, g, GRAD, { recruits: [] }).some((s) => s.id === id),
  ];
  assert.deepEqual(offered(), [false, false]);
  followCoach(store, store.college.teams.find((t) => t.name === commit).id);
  assert.deepEqual(offered(), [true, true]);
});

test('a damaged or out-of-date saved plan falls back to what can still be used', () => {
  const fresh = cleanPlan(store, 'F', GRAD, undefined);
  for (const bad of [null, 7, 'x', [], { meet: 14, everyone: 'yes', recruits: 'x', pins: [], manual: true, lineup: [] }]) {
    assert.deepEqual(cleanPlan(store, 'F', GRAD, bad), fresh);
  }
  const { recruits: ids, pins } = cleanPlan(store, 'F', GRAD, {
    recruits: [ann, ann, cal, 99999, '1', null], pins: { [ann]: [FREE, FREE, 'nonsense', null], [bea]: [FREE], [cal]: 3 },
  });
  assert.deepEqual([ids, pins], [[ann], { [ann]: [FREE], [bea]: [FREE] }]);

  plans[HALLAM] = { gender: 'Q', F: { recruits: [ann], manual: true, lineup: { events: { [FREE]: [ann, ann, null, {}], junk: [1], [BACK]: 5 }, relays: { x: [1] } } } };
  assert.equal(now().gender, 'F');
  assert.deepEqual(now().lineup.events[FREE], [ann]);
  assert.deepEqual(now().lineup.events[BACK], []);
  plans[HALLAM] = 'x';
  assert.deepEqual(now().plan, fresh);
});

test('ticking an event fixes exactly the events a recruit swims, until it is undone', () => {
  change('add', { id: ann });
  const chosen = eventsOf(now().lineup, ann);
  const other = [FREE, BACK, FLY].find((e) => !chosen.includes(e));
  if (chosen.length === 3) change('pin', { id: ann, event: chosen[0] });
  const kept = eventsOf(now().lineup, ann);
  change('pin', { id: ann, event: other });
  assert.deepEqual(eventsOf(now().lineup, ann).sort(), [...kept, other].sort());
  for (const event of eventsOf(now().lineup, ann)) change('pin', { id: ann, event });
  assert.deepEqual(eventsOf(now().lineup, ann), []);
  change('unpin', { id: ann });
  assert.deepEqual(eventsOf(now().lineup, ann), chosen);

  change('pin', { id: ann, event: other });
  const mine = eventsOf(now().lineup, ann);
  change('remove', { id: ann });
  assert.deepEqual(now().lineup, now().before.lineup, 'switched off, their events do nothing');
  change('add', { id: ann });
  assert.deepEqual(eventsOf(now().lineup, ann), mine, 'a recruit switched off and on again keeps their events');
});

test('manual work waits while the lineup is automatic, and a restart replaces it', () => {
  change('add', { id: ann });
  const automatic = now().lineup;
  change('manual');
  assert.deepEqual(now().lineup, automatic, 'manual starts from the automatic lineup');
  const [out] = automatic.events[FREE];
  change('entry', { event: FREE, id: out });
  change('leg', { event: '400-free-relay-Y', leg: 1, value: '' });
  const mine = now().lineup;
  assert.ok(!mine.events[FREE].includes(out));
  assert.equal(mine.relays['400-free-relay-Y'][1], null);

  change('automatic');
  assert.deepEqual(now().lineup, automatic);
  change('manual');
  assert.deepEqual(now().lineup, mine);
  change('restart');
  assert.deepEqual([now().plan.manual, now().lineup], [true, automatic]);
});

test('a manual lineup remembers the meet it was made for', () => {
  const { id } = now().meet;
  change('manual');
  change('meet', { value: '3' });
  assert.deepEqual([now().plan.madeFor, now().meet.id], [id, 3]);
  change('restart');
  assert.equal(now().plan.madeFor, 3);
});

test('a team with no gaps gets nobody from a question about gaps', () => {
  followCoach(store, store.college.teams.find((t) => t.name === 'Cindervale State').id);
  const { filters } = readQuestion('Uncommitted women who fill our gaps', store);
  assert.deepEqual([store.gaps.F, search(store, clean(filters, store)).rows], [[], []]);
});

test('a star adds to the list, a switch adds to the plan, and taking the star away undoes both', () => {
  toggleStar(ann);
  toggleStar(cal);
  assert.deepEqual([starred(store, 'F').map((s) => s.id), starred(store, 'M').map((s) => s.id), now().plan.recruits], [[ann], [cal], []]);
  change('add', { id: bea });
  change('pin', { id: bea, event: eventsOf(now().lineup, bea)[0] });
  assert.deepEqual([starred(store, 'F').map((s) => s.id), now().plan.recruits], [[ann, bea], [bea]], 'adding in What if stars too');
  followCoach(store, WEXMOOR);
  assert.deepEqual([...shortlist], [], 'each coach has a list of their own');
  change('add', { id: bea });
  toggleStar(bea);
  assert.deepEqual([shortlist.has(bea), now().plan.recruits], [false, []]);
  followCoach(store, HALLAM);
  assert.deepEqual([shortlist.has(bea), now().plan.recruits], [true, [bea]], 'and nobody else can change it');
  toggleStar(bea);
  assert.deepEqual([now().plan.recruits, now().plan.pins], [[], {}]);
});

test('taking a star away copes with damaged plans, and older plans fill the list', () => {
  Object.assign(plans, { 1: 'x', 2: null, 3: { F: { recruits: 5 } }, 4: { F: { recruits: [ann, 99999, null], pins: 'x' } } });
  starPlanned(store);
  assert.deepEqual([...shortlist], []);
  followCoach(store, 4);
  assert.deepEqual(planOf(store, 'F').recruits, [ann], 'a plan from before classes were split still opens');
  assert.deepEqual([...shortlist], [ann]);
  toggleStar(ann);
  assert.deepEqual(plans[4].F.recruits, [99999, null]);
});

test('a plan stops at the recruit limit', () => {
  const ids = recruits('F', FREE).slice(0, LIMIT + 1);
  for (const id of ids) change('add', { id });
  assert.deepEqual(now().plan.recruits, ids.slice(0, LIMIT));
});

test('each coach has a plan for women and one for men', () => {
  change('add', { id: ann });
  choose(store, { gender: 'M' });
  change('add', { id: cal });
  assert.deepEqual([now().gender, now().plan.recruits], ['M', [cal]]);
  change('meet', { value: '3' });
  choose(store, { gender: 'F' });
  assert.deepEqual([now().plan.recruits, now().meet.kind], [[ann], 'championship']);

  followCoach(store, WEXMOOR);
  assert.deepEqual([now().team.id, now().plan.recruits], [WEXMOOR, []]);
  change('add', { id: bea });
  followCoach(store, HALLAM);
  assert.deepEqual(planOf(store, 'F').recruits, [ann]);
  assert.deepEqual([planOf(store, 'M').recruits, planOf(store, 'M').meet], [[cal], 3]);
});

test('the rest of the app follows the coach, and leaving goes back to the sample team', () => {
  change('add', { id: ann });
  followCoach(store, WEXMOOR);
  assert.deepEqual([store.program.name, store.program.conference], ['Wexmoor University', 'Lantern Valley Conference']);
  followCoach(store, 0);
  assert.deepEqual([coachTeam, store.program.name], [0, 'Hallam Valley University']);
  followCoach(store, 999);
  assert.equal(coachTeam, 0, 'a team that no longer exists is no coach');
  followCoach(store, HALLAM);
  assert.deepEqual(now().plan.recruits, [ann], 'the plan is still there on return');
});

test('What if finds swimmers by the same filters as the main search', () => {
  const names = (typed) => String(foundRecruits(store, now(), typed));
  assert.match(names('under 1:55 in the 200 free'), /swimmers fit\. These are the first 6/);
  assert.match(names('men under 48 in the 100 free'), /for the women’s team/);
  assert.match(names('zzzz'), /Nobody by that name/);
  assert.match(names('<b>x</b>'), /Nobody by that name/);
});

test('opening one event or the whole roster on a phone changes only that part', () => {
  const page = (view) => String(whatifPage(store, now(), { typed: '', open: new Set(), long: new Set(), event: '', ...view }));
  const opened = (text) => text.match(/aria-expanded="true"/g)?.length ?? 0;
  assert.equal(opened(page({})), 0);
  assert.match(page({}), /aria-expanded="false"/, 'a closed event says so');
  assert.equal(opened(page({ event: '200-free-Y' })), 1);
  assert.match(page({}), /data-name="roster"/);
  assert.doesNotMatch(page({ long: new Set(['roster']) }), /data-name="roster"/);
});

test('swimmers starred before picking a coach go with that coach', () => {
  followCoach(store, 0);
  toggleStar(ann);
  followCoach(store, WEXMOOR);
  assert.deepEqual([...shortlist], [ann]);
  followCoach(store, 0);
  assert.deepEqual([...shortlist], []);
});

test('seniors and juniors have plans of their own, against teams without that year’s graduates', () => {
  const junior = store.swimmers.find((s) => s.g === 'F' && s.grad === NEXT && !s.commit).id;
  assert.deepEqual([GRAD, NEXT], [2027, 2028]);
  change('add', { id: ann });
  choose(store, { grad: NEXT });
  assert.deepEqual([now().grad, now().plan.recruits, now().gone], [NEXT, [], ['SO', 'JR', 'SR']]);
  assert.ok(now().before.scenario.squad.every((s) => s.year === 'FR'));
  change('add', { id: junior });
  assert.equal(cleanPlan(store, 'F', GRAD, { recruits: [junior] }).recruits.length, 0);
  choose(store, { grad: GRAD });
  assert.deepEqual([now().plan.recruits, now().gone], [[ann], ['JR', 'SR']]);
  change('everyone');
  assert.ok(now().before.scenario.squad.some((s) => s.year === 'SR'));
});

test('every team can be scored for both classes', () => {
  for (const { id } of store.college.teams) {
    followCoach(store, id);
    for (const gender of ['F', 'M']) {
      for (const grad of classes(store)) {
        choose(store, { gender, grad });
        const { after, scenario } = now();
        assert.equal(after.standings.length, scenario.teams.length);
        assert.ok(after.points > 0 && Object.values(now().lineup.relays).some((legs) => legs.every(Boolean)), `${id} ${gender} ${grad}`);
      }
    }
  }
});
