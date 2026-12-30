import { linesOf, scoreOf } from '../data.js';
import {
  clock, count, day, eventName, fullName, html, people,
} from '../format.js';
import {
  available, bestRecruits, eventsOf, fixedEntries, LIMIT,
} from '../planner.js';
import { shortlist } from '../saved.js';
import { placings, refusal, relayLegs, whatChanged } from '../whatif.js';
import { GENDERS } from './browse.js';
import { options, ordinal } from './shared.js';

const points = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const signed = (n) => (Math.abs(n) < 0.05 ? '0' : `${n < 0 ? '−' : '+'}${points(Math.abs(n))}`);
const listed = (events) => events.map((e) => eventName(e)).join(', ');

export function whatifPage(store, now, view) {
  const { plan, team } = now;
  const started = plan.recruits.length > 0;
  return html`<header class="title"><div><h1>What if</h1><p>See what potential recruits would do for ${team.name}.</p></div></header>
    ${controls(now)}
    ${view.notice && html`<p class="warn">${view.notice}</p>`}
    ${started ? html`<div class="plan">${answer(now)}${chosen(store, now, view)}
      <div class="tune">${plan.recruits.length < LIMIT ? addRecruit(store, now, view) : html`<p class="note">A plan holds up to ${LIMIT} potential recruits. Remove one to add another.</p>`}
        ${rosterNextYear(now)}${lineupSection(now)}${movers(now)}
        <p class="running"><b>${headline(now)}</b> <button data-do="answer">See standings</button></p></div></div>`
    : html`${addRecruit(store, now, view)}<section class="sides">${standings(now, 'Now', now.before.score)}</section>
      ${rosterNextYear(now)}${lineupSection(now)}${plan.manual && movers(now)}`}`;
}

function controls({ plan, gender, meets }) {
  return html`<div class="filters">
      <label>Team <select id="plan-gender" data-pick-plan="gender">${options(GENDERS, gender)}</select></label>
      <label>Meet <select id="plan-meet" data-pick-plan="meet">${options(meets.map((m) => [m.id, `${m.name}, ${day(m.start)}`]), plan.meet)}</select></label>
      <label class="check"><input type="checkbox" id="plan-seniors" data-pick-plan="seniors" ${plan.seniors ? '' : 'checked'}> Leave out seniors</label>
    </div>
    <p class="note">Scored on that meet’s times. ${plan.seniors ? 'Seniors are included.' : 'Seniors are out for every team.'} Potential recruits use their best yards times to date, with no predicted drops.</p>`;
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
    <p class="note">Before uses the automatic lineup.${gain(now) > 0 && ' The end section of your bar under After is the points added.'}</p></section>`;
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

/** From zero, so length is points. The coach's own bar shows its gain as a second part. */
function bar(total, before, most, own) {
  const width = (n) => `width:${(100 * n) / (most || 1)}%`;
  const base = Math.min(before, total);
  return html`<span class="total ${own ? 'own' : ''}" aria-hidden="true"><i style="${width(base)}"></i>${total > base && html`<i class="more" style="${width(total - base)}"></i>`}</span>`;
}

// ---------- choosing recruits ----------

function addRecruit(store, now, view) {
  const started = now.plan.recruits.length > 0;
  return html`<section><h2>${started ? 'Add another potential recruit' : 'Add a potential recruit to see what changes'}</h2>
    <form id="add-recruit"><label class="sr" for="recruit-name">Potential recruit’s name</label>
      <input id="recruit-name" type="search" value="${view.typed ?? ''}" placeholder="Swimmer’s name" autocomplete="off" enterkeyhint="done"><button class="button">Add</button></form>
    <div id="found-recruits">${foundRecruits(store, now, view.typed ?? '')}</div></section>`;
}

export function matching(store, { gender, plan }, typed) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return available(store, gender, plan).filter((s) => words.every((w) => fullName(s).toLowerCase().includes(w)))
    .sort((a, b) => scoreOf(store, b) - scoreOf(store, a)).slice(0, 6);
}

export function foundRecruits(store, now, typed) {
  const strongest = (s) => linesOf(store, s).filter((l) => l.event.endsWith('Y')).slice(0, 2).map((l) => `${eventName(l.event)} ${clock(l.best.time)}`).join(', ');
  const choices = (rows) => html`<ul class="choices">${rows.map(([s, detail]) => html`<li><button data-do="add" data-id="${s.id}" aria-label="Add ${fullName(s)}"><b>${fullName(s)}</b> <span>${detail}</span></button></li>`)}</ul>`;
  if (typed.trim()) {
    const found = matching(store, now, typed);
    return found.length ? choices(found.map((s) => [s, `${s.grad}, ${s.state}, ${strongest(s)}`]))
      : html`<p class="lead">No ${people(now.gender)} by that name are free to add. Recruits committed to another college are left out.</p>`;
  }
  const starred = available(store, now.gender, now.plan).filter((s) => shortlist.has(s.id));
  return html`<div class="two"><div><h3>Would score most</h3>${choices(bestRecruits(store, now, 5).map(({ recruit, points: n, best }) => [store.swimmerById.get(recruit.id), `${points(n)} points in ${listed(best.map((p) => p.event))}`]))}</div>
    ${starred.length > 0 && html`<div><h3>From your shortlist</h3>${choices(starred.map((s) => [s, strongest(s)]))}</div>`}</div>`;
}

// ---------- one recruit ----------

const SHOWN = 4;

/** The side menu: everyone picked so far, with their events. */
const chosen = (store, now, view) => html`<section class="chosen" aria-labelledby="chosen-title"><h2 id="chosen-title">Potential recruits</h2>
  ${now.plan.recruits.map((id) => recruitBlock(store, now, id, view))}</section>`;

function recruitBlock(store, now, id, view) {
  const { plan, scenario, lineup, meet } = now;
  const swimmer = store.swimmerById.get(id);
  const mine = eventsOf(lineup, id);
  const relays = Object.keys(lineup.relays).filter((e) => lineup.relays[e].includes(id));
  const all = placings(scenario, lineup, scenario.squad.find((s) => s.id === id));
  const rows = view.open.has(id) ? all : all.filter((p, i) => i < SHOWN || mine.includes(p.event));
  const blocked = blockedEvents(now, id, rows, mine);
  return html`<article class="recruit"><div class="head"><h3 id="recruit-${id}" tabindex="-1"><a href="#swimmer-${id}">${fullName(swimmer)}</a></h3>
      <button class="link" data-do="remove" data-id="${id}" aria-label="Remove ${fullName(swimmer)}">Remove</button></div>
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
const NEXT_YEAR = { FR: 'Sophomore', SO: 'Junior', JR: 'Senior' };

/** Everyone returning, a year older, and the potential recruits picked so far. */
function rosterNextYear(now) {
  const { scenario, lineup } = now;
  const roster = scenario.squad.filter((s) => s.year !== 'SR').map((s) => ({ ...s, points: earned(now, s.id) }))
    .sort((a, b) => b.recruit - a.recruit || b.points - a.points);
  const added = roster.filter((s) => s.recruit).length;
  return html`<section><h2>Next year’s roster</h2>
    <p class="lead">${count(roster.length - added, 'returning swimmer')}${added > 0 && ` and ${count(added, 'potential recruit')}`}. Points are from individual events in the lineup below.</p>
    <table class="roster"><thead><tr><th>Swimmer</th><th>Year</th><th class="n">Points</th></tr></thead><tbody>
      ${roster.map((s) => html`<tr><td>${nameOf(s)}<small>${listed(eventsOf(lineup, s.id)) || 'No individual events'}</small></td>
        <td>${s.recruit ? `Class of ${s.year}` : NEXT_YEAR[s.year]}</td><td class="n"><b>${points(s.points)}</b></td></tr>`)}</tbody></table></section>`;
}

// ---------- the lineup ----------

function lineupSection(now) {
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
    <div class="events">${scenario.events.map((event) => eventBlock(now, event))}</div>
    <h2 class="relays">Relays</h2><div class="events">${scenario.relays.map((event) => relayBlock(now, event))}</div></section>`;
}

/** Changing the meet, the seniors or the recruits can leave saved entries with nowhere to go. */
function leftOut(saved, lineup) {
  const entries = ({ events, relays }) => [events, relays].flatMap((group) => Object.values(group).flat()).filter(Boolean).length;
  const missing = entries(saved) - entries(lineup);
  return missing > 0 && html`<p class="warn">${count(missing, 'entry does', 'entries do')} not fit this plan and will be dropped if you edit the lineup.</p>`;
}

const nameOf = (swimmer) => html`${swimmer.name}${swimmer.recruit && html` <b class="new">potential recruit</b>`}`;

function eventBlock({ plan, scenario, lineup, after, team }, event) {
  const entries = after.events[event].filter((x) => x.team === team.id);
  const squad = new Map(scenario.squad.map((s) => [s.id, s]));
  const name = eventName(event);
  return html`<div><h3>${name}</h3>${entries.length ? html`<table><thead class="sr"><tr><th>Place</th><th>Swimmer</th><th>Time</th><th>Points</th>${plan.manual && html`<th>Take out</th>`}</tr></thead><tbody>
    ${entries.map((x) => html`<tr><td>${ordinal(x.place)}</td><td>${nameOf(squad.get(x.id))}</td><td class="n">${clock(x.time)}</td><td class="n"><b>${points(x.points)}</b></td>
      ${plan.manual && html`<td class="n"><button class="out" data-do="entry" data-event="${event}" data-id="${x.id}" aria-label="Take ${x.name} out of the ${name}">×</button></td>`}</tr>`)}</tbody></table>` : html`<p class="note">Nobody entered</p>`}
    ${plan.manual && html`<div class="enter"><select id="enter-${event}" aria-label="Swimmer to add to the ${name}"><option value="">Choose a swimmer</option>
      ${candidates(scenario.squad.filter((s) => !lineup.events[event].includes(s.id)), (s) => refusal(scenario, lineup, s.id, event), (s) => s.times[event])}</select><button class="button quiet" data-do="entry" data-event="${event}" aria-label="Add to the ${name}">Add</button></div>`}</div>`;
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

function relayBlock({ plan, scenario, lineup, after, team }, event) {
  const result = after.relays[event]?.find((r) => r.team === team.id);
  const squad = new Map(scenario.squad.map((s) => [s.id, s]));
  const legs = lineup.relays[event];
  return html`<div><h3>${eventName(event)}</h3>
    <p>${result ? html`${ordinal(result.place)}, ${clock(result.time)}, <b>${points(result.points)} points</b>` : 'Needs four swimmers to score'}</p>
    <table class="legs"><tbody>${legs.map((id, leg) => html`<tr><td>${legName(event, leg)}</td><td>${plan.manual ? legPicker(scenario, lineup, event, leg) : id ? nameOf(squad.get(id)) : 'Nobody'}</td></tr>`)}</tbody></table></div>`;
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

function movers({ before, lineup, scenario }) {
  const moved = whatChanged(before.lineup, lineup, scenario).filter((x) => !x.recruit)
    .reverse(); // biggest loss first
  const side = ({ events }) => (events.length ? listed(events) : 'No individual events');
  return html`<section><h2>Who moves</h2>${moved.length ? html`<table class="stack"><thead><tr><th>Teammate</th><th>Events before</th><th>Events after</th><th class="n">Points</th></tr></thead><tbody>
    ${moved.map((x) => html`<tr><td><b>${x.name}</b></td><td data-l="Before">${side(x.before)}</td><td data-l="After">${side(x.before) === side(x.after) ? 'Same events' : side(x.after)}</td>
      <td class="n" data-l="Points">${points(x.before.points)} to ${points(x.after.points)} (${signed(x.after.points - x.before.points)})</td></tr>`)}</tbody></table>` : html`<p class="lead">Nobody else’s events or points change.</p>`}</section>`;
}
