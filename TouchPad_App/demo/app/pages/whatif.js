import {
  clock, count, day, eventName, fullName, html, seasonName,
} from '../format.js';
import {
  canRecruit, classes, eventsOf, fixedEntries, LIMIT, starred,
} from '../planner.js';
import { gradOf, placings, refusal, relayLegs, whatChanged } from '../whatif.js';
import { GENDERS } from './browse.js';
import { addRecruit, strongest } from './add-recruit.js';
import { listed, options, ordinal, points, star } from './shared.js';

const signed = (n) => (Math.abs(n) < 0.05 ? '0' : `${n < 0 ? '−' : '+'}${points(Math.abs(n))}`);

export function whatifPage(store, now, view) {
  const { plan, team } = now;
  const started = plan.recruits.length > 0;
  const saved = starred(store, now.gender).length > 0;
  const nowStandings = () => html`<section class="sides now">${standings(now, 'Now', now.before.score)}</section>`;
  return html`<header class="title"><div><h1>Roster builder</h1><p>See what potential recruits would do for ${team.name}.</p></div></header>
    ${classBar(store, now)}
    ${controls(now)}
    ${saved ? html`<div class="plan">${started ? answer(now) : nowStandings()}${chosen(store, now, view)}
      <div class="tune">${plan.recruits.length < LIMIT ? addRecruit(store, now, view) : html`<p class="note">${FULL}</p>`}
        ${rosterNextYear(store, now, view)}${lineupSection(now, view)}${(started || plan.manual) && movers(now, view)}
        ${started && html`<p class="running"><b>${headline(now)}</b> <button data-do="answer">See standings</button></p>`}</div></div>`
    : html`${addRecruit(store, now, view)}${nowStandings()}
      ${rosterNextYear(store, now, view)}${lineupSection(now, view)}${plan.manual && movers(now, view)}`}`;
}

/** On a phone, a long table starts with its first rows. The button opens the rest. */
const rest = (view, name, hidden) => (hidden && !view.long.has(name) ? 'rest' : '');
const showAll = (view, name, words) => !view.long.has(name) && html`<button class="button quiet phone" data-do="long" data-name="${name}">${words}</button>`;

const CLASS_NAMES = ['Seniors', 'Juniors'];
const YEAR_NAMES = { FR: 'freshmen', SO: 'sophomores', JR: 'juniors', SR: 'seniors' };
const inWords = (list) => new Intl.ListFormat('en-US').format(list);

/** Seniors and juniors arrive in different years, so each class has a plan and a team of its own. */
function classBar(store, { gender, grad, gone, plan }) {
  const arriving = CLASS_NAMES[classes(store).indexOf(grad)];
  return html`<div class="classes" role="group" aria-label="High school class">${classes(store).map((year, i) => html`<button id="class-${year}" data-do="grad" data-value="${year}" aria-pressed="${String(year === grad)}"><b>${CLASS_NAMES[i]}</b> <span>Class of ${year}, ${starred(store, gender, year).length} saved</span></button>`)}</div>
    <p class="lead">High school ${arriving.toLowerCase()} arrive in fall ${grad}. ${plan.everyone ? 'Every college swimmer from last season is counted, including those who will have graduated.' : `Last season’s college ${inWords(gone.map((year) => YEAR_NAMES[year]))} will have graduated by then, so they are off every team.`}</p>`;
}

function controls({ plan, gender, meets }) {
  return html`<div class="filters">
      <label>Team <select id="plan-gender" data-pick-plan="gender">${options(GENDERS, gender)}</select></label>
      <label>Meet <select id="plan-meet" data-pick-plan="meet">${options(meets.map((m) => [m.id, `${m.name}, ${day(m.start)}`]), plan.meet)}</select></label>
      <label class="check"><input type="checkbox" id="plan-everyone" data-pick-plan="everyone" ${plan.everyone ? '' : 'checked'}> Leave out graduates</label>
    </div>
    <p class="note">Scored on that meet’s times. Potential recruits use their best yards times to date, with no predicted drops.</p>`;
}

// ---------- the answer ----------

/** A dual has a winner. Bigger meets have places. */
function finish(meet, { standings: teams, place }) {
  if (meet.kind !== 'dual') return ordinal(place);
  if (teams.filter((s) => s.place === 1).length > 1) return 'Tie';
  return place === 1 ? 'Win' : 'Loss';
}
const gain = ({ before, after }) => after.points - before.score.points;
export const headline = (now) => `${signed(gain(now))} points with ${count(now.plan.recruits.length, 'potential recruit')}`;

function answer(now) {
  const { before, after } = now;
  return html`<section id="answer" tabindex="-1"><h2>${headline(now)}</h2>
    <div class="sides">${standings(now, 'Before', before.score)}${standings(now, 'After', after)}</div>
    ${bothSides(now)}
    <p class="note">Before uses the automatic lineup.${gain(now) > 0 && ' The end section of your bar is the points added.'}</p></section>`;
}

/** One side of the comparison: how the coach's team finishes, then everyone's points. */
function standings({ team, meet, before, after }, title, score) {
  // Both sides share one scale, so their bars can be compared.
  const most = Math.max(before.score.standings[0].points, after.standings[0].points);
  return html`<div><h3>${title}: ${finish(meet, score)}</h3>
    <table class="standings"><thead class="sr"><tr><th>Place</th><th>Team</th><th>Points</th></tr></thead><tbody>
      ${score.standings.map((s) => html`<tr class="${s.team === team.id ? 'on' : ''}"><td>${ordinal(s.place)}</td>
        <td>${s.name}${bar(s.points, s.team === team.id ? before.score.points : s.points, most, s.team === team.id)}</td><td class="n"><b>${points(s.points)}</b></td></tr>`)}
    </tbody></table></div>`;
}

/** The same comparison on a phone: one row for each team, with both scores on it. */
function bothSides({ team, meet, before, after }) {
  const was = new Map(before.score.standings.map((s) => [s.team, s]));
  const most = Math.max(before.score.standings[0].points, after.standings[0].points);
  const side = (s) => html`<td class="n">${points(s.points)}<small>${ordinal(s.place)}</small></td>`;
  return html`<table class="both"><thead><tr><th>Team</th><th class="n">Before: ${finish(meet, before.score)}</th><th class="n">After: ${finish(meet, after)}</th></tr></thead><tbody>
    ${after.standings.map((s) => html`<tr class="${s.team === team.id ? 'on' : ''}"><td>${s.name}${bar(s.points, s.team === team.id ? before.score.points : s.points, most, s.team === team.id)}</td>${side(was.get(s.team))}${side(s)}</tr>`)}</tbody></table>`;
}

/** From zero, so length is points. The coach's own bar shows its gain as a second part. */
function bar(total, before, most, own) {
  const width = (n) => `width:${(100 * n) / (most || 1)}%`;
  const base = Math.min(before, total);
  return html`<span class="total ${own ? 'own' : ''}" aria-hidden="true"><i style="${width(base)}"></i>${total > base && html`<i class="more" style="${width(total - base)}"></i>`}</span>`;
}

// ---------- one recruit ----------

const SHOWN = 4;
const FULL = `Up to ${LIMIT} potential recruits can be on at once. Turn one off to use another.`;

/** The side menu: everyone starred. Those switched on swim in the plan and show their events. */
const chosen = (store, now, view) => html`<section class="chosen" aria-labelledby="chosen-title"><h2 id="chosen-title">Potential recruits</h2>
  <p class="note">${now.plan.recruits.length >= LIMIT ? FULL : starred(store, now.gender, now.grad).length ? 'Turn a swimmer on to count them in the lineup and points.' : `Nobody saved from the class of ${now.grad} yet.`}</p>
  ${starred(store, now.gender, now.grad).map((s) => (now.plan.recruits.includes(s.id) ? recruitBlock(store, now, s.id, view) : html`<article class="recruit">${recruitHead(store, now, s, false)}
    <p class="note">${canRecruit(store, s) ? `${s.grad}, ${s.state}, ${strongest(store, s)}` : `Committed to ${s.commit}, so not available.`}</p></article>`))}
  ${tooYoung(store, now)}</section>`;

/** By the time these swimmers arrive, everyone on the sample college teams will have graduated. */
function tooYoung(store, { gender }) {
  const younger = starred(store, gender).filter((s) => s.grad > classes(store)[1]);
  return younger.length > 0 && html`<p class="note">Also on your list, but too young to plan for yet: ${younger.map((s) => `${fullName(s)} (${s.grad})`).join(', ')}.</p>`;
}

function recruitHead(store, { plan }, s, on) {
  const closed = !on && (plan.recruits.length >= LIMIT || !canRecruit(store, s));
  return html`<div class="head"><h3 id="recruit-${s.id}" tabindex="-1"><label class="check"><input type="checkbox" role="switch" class="switch" id="on-${s.id}" data-on data-id="${s.id}" ${on ? 'checked' : ''} ${closed ? 'disabled' : ''}> ${fullName(s)}</label></h3>
    <a href="#swimmer-${s.id}" aria-label="${fullName(s)}, times and splits">Times</a>${star(s)}</div>`;
}

function recruitBlock(store, now, id, view) {
  const { plan, scenario, lineup, meet } = now;
  const swimmer = store.swimmerById.get(id);
  const mine = eventsOf(lineup, id);
  const relays = Object.keys(lineup.relays).filter((e) => lineup.relays[e].includes(id));
  const all = placings(scenario, lineup, scenario.squad.find((s) => s.id === id));
  const rows = view.open.has(id) ? all : all.filter((p, i) => i < SHOWN || mine.includes(p.event));
  const blocked = blockedEvents(now, id, rows, mine);
  return html`<article class="recruit">${recruitHead(store, now, swimmer, true)}
    <p>${points(earned(now, id))} points in ${count(mine.length, 'event')}${relays.length > 0 && html`, and swims the ${listed(relays)}`}</p>
    <table><thead><tr><th>Swims</th><th class="n">Time</th><th class="n">Place</th><th class="n">Points</th></tr></thead><tbody>
      ${rows.map((p) => html`<tr><td><label class="check"><input type="checkbox" id="pin-${id}-${p.event}" data-pin="${p.event}" data-id="${id}" ${mine.includes(p.event) ? 'checked' : ''} ${blocked.has(p.event) ? 'disabled' : ''}> ${eventName(p.event)}</label></td>
        <td class="n">${clock(p.time)}</td><td class="n">${ordinal(p.place)}</td><td class="n"><b>${points(p.points)}</b></td></tr>`)}</tbody></table>
    ${reasons(blocked)}
    <p>${all.length > rows.length && html`<button class="link" data-do="all" data-id="${id}">Show all ${all.length} events</button>`}
      ${!plan.manual && plan.pins[id] && html`<button class="link" data-do="unpin" data-id="${id}">Pick the best events for ${swimmer.first}</button>`}</p>
    ${!all.length && html`<p class="lead">No yards times in the events at the ${meet.name}.</p>`}</article>`;
}

/** Event -> why its box cannot be ticked. */
function blockedEvents(now, id, rows, mine) {
  const fixed = fixedEntries(now, id);
  return new Map(rows.filter((p) => !mine.includes(p.event)).map((p) => [p.event, refusal(now.scenario, fixed, id, p.event)]).filter(([, reason]) => reason));
}
function reasons(blocked) {
  const byReason = Map.groupBy(blocked.keys(), (event) => blocked.get(event));
  return [...byReason].map(([reason, events]) => html`<p class="note">${listed(events)}: ${reason}.</p>`);
}

// ---------- next year's roster ----------

const earned = ({ lineup, after }, id) => eventsOf(lineup, id)
  .reduce((sum, event) => sum + after.events[event].find((x) => x.id === id).points, 0);
const TOP = 5;
const COLLEGE_YEARS = ['Senior', 'Junior', 'Sophomore'];

/** Everyone still in college when this class arrives, in the year they will be in, and the potential recruits picked so far. */
function rosterNextYear(store, now, view) {
  const { scenario, lineup, grad, gone } = now;
  const roster = scenario.squad.filter((s) => !gone.includes(s.year)).map((s) => ({ ...s, points: earned(now, s.id) }))
    .sort((a, b) => b.recruit - a.recruit || b.points - a.points);
  const added = roster.filter((s) => s.recruit).length;
  return html`<section><h2>Potential roster for ${seasonName(grad)}</h2>
    <p class="lead">${count(roster.length - added, 'returning swimmer')}${added > 0 && ` and ${count(added, 'potential recruit')}`}. Points are from individual events in the lineup below.</p>
    <table class="roster"><thead><tr><th>Swimmer</th><th>Year</th><th class="n">Points</th></tr></thead><tbody>
      ${roster.map((s, i) => html`<tr class="${rest(view, 'roster', i >= added + TOP)}"><td>${nameOf(s)}<small>${listed(eventsOf(lineup, s.id)) || 'No individual events'}</small></td>
        <td>${s.recruit ? `Class of ${s.year}` : COLLEGE_YEARS[gradOf(store, s.year) - grad - 1]}</td><td class="n"><b>${points(s.points)}</b></td></tr>`)}</tbody></table>
    ${roster.length > added + TOP && showAll(view, 'roster', `Show all ${roster.length} swimmers`)}</section>`;
}

// ---------- the lineup ----------

function lineupSection(now, view) {
  const { plan, scenario } = now;
  const mode = (value, name) => html`<label class="check"><input type="radio" name="mode" id="mode-${value}" value="${value}" data-mode ${plan.manual === (value === 'manual') ? 'checked' : ''}> ${name}</label>`;
  const { individual, total, perEvent } = scenario.rules;
  return html`<section><h2>Lineup</h2>
    <fieldset class="modes"><legend class="sr">How the lineup is made</legend>${mode('automatic', 'Automatic')}${mode('manual', 'Manual')}</fieldset>
    <p class="note">${plan.manual ? 'You choose every swimmer. Switching to Automatic keeps this lineup for later.' : 'Refills after each change, around the events you ticked for potential recruits.'}
      Each swimmer can swim ${individual} individual events and ${total} with relays.${perEvent && ` Each team can enter ${perEvent} per event.`}</p>
    ${plan.manual && plan.madeFor !== plan.meet && html`<p class="warn">You made this lineup for another meet, so some events may be empty here.</p>`}
    ${plan.manual && leftOut(plan.lineup, now.lineup)}
    ${plan.manual && html`<button class="button quiet" id="restart" data-do="restart">Replace with the automatic lineup</button>`}
    <div class="events">${scenario.events.map((event) => eventBlock(now, event, view))}</div>
    <h2 class="relays">Relays</h2><div class="events">${scenario.relays.map((event) => relayBlock(now, event, view))}</div></section>`;
}

/** Changing the meet, the graduates or the recruits can leave saved entries with nowhere to go. */
function leftOut(saved, lineup) {
  const entries = ({ events, relays }) => [events, relays].flatMap((group) => Object.values(group).flat()).filter(Boolean).length;
  const missing = entries(saved) - entries(lineup);
  return missing > 0 && html`<p class="warn">${count(missing, 'entry does', 'entries do')} not fit this plan and will be dropped if you edit the lineup.</p>`;
}

/** On a phone each event is one line until it is opened. On a computer they are all open. */
const lineupBlock = (view, event, summary, body) => html`<div class="event ${view.event === event ? 'open' : ''}"><h3>${eventName(event)}</h3>
  <button class="fold" id="fold-${event}" data-do="fold" data-event="${event}" aria-expanded="${String(view.event === event)}"><b>${eventName(event)}</b> <span>${summary}</span></button>${body}</div>`;

const nameOf = (swimmer) => html`${swimmer.name}${swimmer.recruit && html` <b class="new">potential recruit</b>`}`;

function eventBlock({ plan, scenario, lineup, after, team }, event, view) {
  const entries = after.events[event].filter((x) => x.team === team.id);
  const squad = new Map(scenario.squad.map((s) => [s.id, s]));
  const name = eventName(event);
  const summary = entries.length ? `${entries.length} entered, ${points(entries.reduce((sum, x) => sum + x.points, 0))} points` : 'Nobody entered';
  return lineupBlock(view, event, summary, html`${entries.length ? html`<table><thead class="sr"><tr><th>Place</th><th>Swimmer</th><th>Time</th><th>Points</th>${plan.manual && html`<th>Take out</th>`}</tr></thead><tbody>
    ${entries.map((x) => html`<tr><td>${ordinal(x.place)}</td><td>${nameOf(squad.get(x.id))}</td><td class="n">${clock(x.time)}</td><td class="n"><b>${points(x.points)}</b></td>
      ${plan.manual && html`<td class="n"><button class="out" data-do="entry" data-event="${event}" data-id="${x.id}" aria-label="Take ${x.name} out of the ${name}">×</button></td>`}</tr>`)}</tbody></table>` : html`<p class="note">Nobody entered</p>`}
    ${plan.manual && html`<div class="enter"><select id="enter-${event}" aria-label="Swimmer to add to the ${name}"><option value="">Choose a swimmer</option>
      ${candidates(scenario.squad.filter((s) => !lineup.events[event].includes(s.id)), (s) => refusal(scenario, lineup, s.id, event), (s) => s.times[event])}</select><button class="button quiet" data-do="entry" data-event="${event}" aria-label="Add to the ${name}">Add</button></div>`}`);
}

/** Who can be chosen, fastest first, then who cannot and why. */
function candidates(squad, why, time, chosen) {
  const all = squad.map((s) => ({ s, reason: why(s) }));
  const free = all.filter((x) => !x.reason).sort((a, b) => time(a.s) - time(b.s));
  const refused = all.filter((x) => x.reason);
  return html`${options(free.map(({ s }) => [s.id, `${s.name} ${clock(time(s))}${s.recruit ? ', potential recruit' : ''}`]), chosen)}
    ${refused.length > 0 && html`<optgroup label="Cannot be added">${refused.map(({ s, reason }) => html`<option disabled>${s.name}: ${reason}</option>`)}</optgroup>`}`;
}

const MEDLEY = ['Back', 'Breast', 'Fly', 'Free'];
const legName = (event, leg) => (event.includes('medley') ? MEDLEY[leg] : `Leg ${leg + 1}`);

function relayBlock({ plan, scenario, lineup, after, team }, event, view) {
  const result = after.relays[event]?.find((r) => r.team === team.id);
  const squad = new Map(scenario.squad.map((s) => [s.id, s]));
  const legs = lineup.relays[event];
  const summary = result ? `${ordinal(result.place)}, ${points(result.points)} points` : 'Not complete';
  return lineupBlock(view, event, summary, html`<p>${result ? html`${ordinal(result.place)}, ${clock(result.time)}, <b>${points(result.points)} points</b>` : 'Needs four swimmers to score'}</p>
    <table class="legs"><tbody>${legs.map((id, leg) => html`<tr><td>${legName(event, leg)}</td><td>${plan.manual ? legPicker(scenario, lineup, event, leg) : id ? nameOf(squad.get(id)) : 'Nobody'}</td></tr>`)}</tbody></table>`);
}

function legPicker(scenario, lineup, event, leg) {
  const legs = lineup.relays[event];
  // The swimmer in this leg gives it up, so their place does not count against anyone.
  const open = { ...lineup, relays: { ...lineup.relays, [event]: legs.with(leg, null) } };
  const key = relayLegs(event)[leg];
  return html`<select id="leg-${event}-${leg}" data-leg="${leg}" data-event="${event}" aria-label="${eventName(event)}, ${legName(event, leg)}"><option value="">Nobody</option>
    ${candidates(scenario.squad, (s) => refusal(scenario, open, s.id, event, leg), (s) => s.legs[key], legs[leg])}</select>`;
}

// ---------- who moves ----------

function movers({ before, lineup, scenario }, view) {
  const moved = whatChanged(before.lineup, lineup, scenario).filter((x) => !x.recruit)
    .reverse(); // biggest loss first
  const side = ({ events }) => (events.length ? listed(events) : 'No individual events');
  return html`<section><h2>Who moves</h2>${moved.length ? html`<table class="stack movers"><thead><tr><th>Teammate</th><th>Events before</th><th>Events after</th><th class="n">Points</th></tr></thead><tbody>
    ${moved.map((x, i) => html`<tr class="${rest(view, 'movers', i >= TOP)}"><td><b>${x.name}</b></td><td data-l="Before">${side(x.before)}</td><td data-l="After">${side(x.before) === side(x.after) ? 'Same events' : side(x.after)}</td>
      <td class="n" data-l="Points">${points(x.before.points)} to ${points(x.after.points)} (${signed(x.after.points - x.before.points)})</td></tr>`)}</tbody></table>${moved.length > TOP && showAll(view, 'movers', `Show all ${moved.length} teammates`)}` : html`<p class="lead">Nobody else’s events or points change.</p>`}</section>`;
}
