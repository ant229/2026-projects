import { finalFor, lineOf, linesOf, returningScorers, scoreOf } from '../data.js';
import { lineChart } from '../charts.js';
import {
  clock, count, day, eventName, fullName, height, html, people, seasonName, seasonOf,
} from '../format.js';
import { coachName } from '../planner.js';
import { account, coachTeam } from '../saved.js';
import { options, star, swimmerLink } from './shared.js';
import { GENDERS } from './browse.js';

export function programPage(store, view) {
  const { program, gaps } = store;
  const gender = view.gender ?? 'F';
  const events = Object.keys(program.cuts[gender]);
  return html`<header class="title"><div><h1>${program.name}</h1><p>${coachTeam ? `${coachName(store)}’s team.` : html`This sample team is shown until you <a href="#coach">pick a coach</a>.`} Every recruit is compared with it and the ${program.conference}.</p></div></header>
    <div class="filters"><label>Team <select id="program-gender" data-view="gender">${options(GENDERS, gender)}</select></label></div>
    <section class="need">${gaps[gender].length ? html`<h2>${count(gaps[gender].length, 'event needs', 'events need')} recruits</h2><p class="lead">Fewer than two returning ${people(gender)} would score in ${gaps[gender].length === 1 ? 'it' : 'these'}.</p>` : html`<h2>Every event is covered</h2><p class="lead">At least two returning ${people(gender)} would score in each.</p>`}
      <div class="gaps">${gaps[gender].map((e) => html`<button data-ask="Uncommitted ${people(gender)} ${clock(program.cuts[gender][e][2])} or faster in the ${eventName(e)}"><b>${eventName(e)}</b> <span>Find recruits at ${clock(program.cuts[gender][e][2])} or faster</span></button>`)}</div></section>
    <section><h2>Returning scorers and conference times</h2><div class="scroll"><table><thead><tr><th>Event</th><th>Returning swimmers who score</th><th class="n">A final</th><th class="n">B final</th><th class="n">C final</th></tr></thead><tbody>
      ${events.map((e) => {
        const scorers = returningScorers(program, gender, e);
        return html`<tr class="${gaps[gender].includes(e) ? 'on' : ''}"><td><b>${eventName(e)}</b></td><td>${scorers.length ? scorers.slice(0, 4).map((r) => `${r.name} ${clock(r.times[e])}`).join(', ') + (scorers.length > 4 ? ` and ${scorers.length - 4} more` : '') : 'None'}</td>${program.cuts[gender][e].map((c) => html`<td class="n">${clock(c)}</td>`)}</tr>`;
      })}</tbody></table></div><p class="note">Seniors are left out. Events that need recruits are highlighted.</p></section>`;
}

export function shortlistPage(store, ids, view) {
  const rows = ids.map((id) => store.swimmerById.get(id)).filter(Boolean);
  const picked = (view.picked ?? '').split('-').filter((id) => rows.some((s) => String(s.id) === id));
  if (!rows.length) {
    return html`<header class="title"><div><h1>Potential recruits</h1><p>Star a swimmer in any list to save them ${account ? 'to your account' : 'here, in this browser'}. Then compare them side by side, or switch them on in Roster builder.</p></div></header>`;
  }
  return html`<header class="title"><div><h1>Potential recruits</h1><p>${account ? 'Saved to your account.' : `${coachTeam ? `${coachName(store)}’s list, saved` : 'Saved'} in this browser only.`} Pick two or three to compare.</p></div></header>
    <table class="stack"><thead><tr><th>Compare</th><th>Swimmer</th><th class="n">Class</th><th>Best events</th><th class="n">Recruit score</th><th class="n">GPA</th><th>Status</th><th><span class="sr">Remove</span></th></tr></thead><tbody>
      ${rows.map((s) => html`<tr><td data-l="Compare"><input type="checkbox" id="pick-${s.id}" data-pick="${s.id}" aria-label="Compare ${fullName(s)}" ${picked.includes(String(s.id)) ? 'checked' : ''} ${picked.length === 3 && !picked.includes(String(s.id)) ? 'disabled' : ''}></td>
        <td>${swimmerLink(s)}</td><td class="n" data-l="Class">${s.grad}</td><td data-l="Best events">${linesOf(store, s).filter((l) => l.event.endsWith('Y')).slice(0, 3).map((l) => `${eventName(l.event)} ${clock(l.best.time)}`).join(', ')}</td>
        <td class="n" data-l="Score">${scoreOf(store, s)}</td><td class="n" data-l="GPA">${s.gpa.toFixed(2)}</td><td data-l="Status">${s.commit ? `Committed to ${s.commit}` : 'Uncommitted'}</td><td>${star(s)}</td></tr>`)}
    </tbody></table>
    <p class="actions">${picked.length > 1 ? html`<a class="button" href="#compare-${picked.join('-')}">Compare ${picked.length} swimmers</a>` : html`<button class="button" disabled>Compare swimmers</button>`}
      <button class="button quiet" id="copy-shortlist">Copy as a table</button>${coachTeam > 0 && html`
      <a class="button quiet" href="#roster">Open Roster builder</a>`}</p>`;
}
export const shortlistText = (store, ids) => [['Name', 'Class', 'State', 'Best events', 'Recruit score', 'GPA', 'Status'],
  ...ids.map((id) => store.swimmerById.get(id)).filter(Boolean).map((s) => [fullName(s), s.grad, s.state,
    linesOf(store, s).slice(0, 3).map((l) => `${eventName(l.event)} ${clock(l.best.time)}`).join(', '), scoreOf(store, s), s.gpa, s.commit ?? 'Uncommitted'])]
  .map((row) => row.join('\t')).join('\n');

const COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)'];

export function comparePage(store, swimmers, view) {
  const shared = store.events.filter((e) => swimmers.filter((s) => lineOf(store, s, e)).length > 1);
  const strength = (e) => swimmers.reduce((sum, s) => sum + (lineOf(store, s, e)?.points ?? 0), e.endsWith('Y') ? 1 : -3000);
  const event = shared.includes(view.event) ? view.event : [...shared].sort((a, b) => strength(b) - strength(a))[0];
  view.event = event;
  const facts = [['Class', (s) => s.grad], ['State', (s) => s.state], ['Recruit score', (s) => scoreOf(store, s)], ['GPA', (s) => s.gpa.toFixed(2)],
    ['Interested in', (s) => s.major], ['Height', (s) => height(s.cm)], ['Status', (s) => (s.commit ? `Committed to ${s.commit}` : 'Uncommitted')]];
  return html`<header class="title"><h1>${swimmers.map(fullName).join(' and ')}</h1></header>
    ${event ? html`<section><div class="head"><h2>${eventName(event)} progression</h2><label>Event <select id="compare-event" data-view="event">${shared.map((e) => html`<option value="${e}" ${e === event ? 'selected' : ''}>${eventName(e)}</option>`)}</select></label></div>
      <p class="legend">${swimmers.map((s, i) => html`<span class="${i === 2 ? 'dashed' : ''}" style="--c:${COLORS[i]}">${fullName(s)}</span>`)}</p><div class="chart" id="versus"></div></section>` : html`<p class="lead">These swimmers have not raced any of the same events.</p>`}
    <section><h2>Side by side</h2><div class="scroll"><table class="versus"><thead><tr><th></th>${swimmers.map((s) => html`<th>${swimmerLink(s)}</th>`)}</tr></thead><tbody>
      ${facts.map(([name, get]) => html`<tr><td>${name}</td>${swimmers.map((s) => html`<td>${get(s)}</td>`)}</tr>`)}
      ${shared.map((e) => {
        const times = swimmers.map((s) => lineOf(store, s, e)?.best.time);
        const best = Math.min(...times.filter(Boolean));
        return html`<tr><td>${eventName(e)}</td>${swimmers.map((s, i) => {
          const final = times[i] && finalFor(store, e, s.g, times[i]);
          return html`<td>${times[i] ? html`${times[i] === best && swimmers.every((x) => x.g === s.g) ? html`<b class="best">${clock(times[i])}</b>` : clock(times[i])}${final ? ` ${final} final` : ''}` : 'No time'}</td>`;
        })}</tr>`;
      })}</tbody></table></div><p class="note">The fastest time is highlighted when everyone is the same gender.</p></section>`;
}

export function drawVersus(store, host, swimmers, event) {
  const lines = swimmers.map((s) => lineOf(store, s, event));
  const first = Math.min(...lines.filter(Boolean).map((l) => seasonOf(l.swims[0].date)));
  const last = seasonOf(store.asOf);
  lineChart(host, {
    label: `Best ${eventName(event)} time over the years for each swimmer`, format: clock,
    xRange: [Date.parse(`${first}-09-01`), Date.parse(store.asOf) + 12 * 86400000],
    xTicks: Array.from({ length: last - first + 1 }, (_, i) => ({ x: Date.parse(`${first + i}-09-01`), name: seasonName(first + i), anchor: 'start' })),
    series: lines.map((line, i) => {
      let record = Infinity;
      const records = (line?.swims ?? []).filter((x) => x.time < record && (record = x.time));
      const points = records.map((x) => ({ x: Date.parse(x.date), y: x.time, big: true, title: x.meet.name, note: day(x.date) }));
      if (points.length) points.push({ x: Date.parse(store.asOf), y: record, hidden: true });
      return { name: fullName(swimmers[i]), color: COLORS[i], path: 'step', dashed: i === 2, points };
    }).filter((s) => s.points.length),
  });
}
