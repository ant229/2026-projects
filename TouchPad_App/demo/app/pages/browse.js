import { finalFor, gradeBests, ranking, scoreOf, linesOf } from '../data.js';
import { histogram, lineChart } from '../charts.js';
import {
  clock, count, courseName, day, eventName, fullName, html, parseEvent, people, seasonName, seasonOf, seconds,
} from '../format.js';
import { eventOptions, options, ordinal, roundName, star, swimmerLink, teamLink } from './shared.js';

export const GENDERS = [['F', 'Women'], ['M', 'Men']];

// ---------- directory ----------

export function browsePage(store, view) {
  const season = Number(view.season ?? seasonOf(store.asOf));
  const seasons = [...new Set(store.meets.map((m) => seasonOf(m.start)))].reverse();
  const eventLinks = (course) => html`<div class="links">${store.events.filter((e) => e.endsWith(course)).map((e) =>
    html`<a href="#event-${e.toLowerCase()}-f">${eventName(e, false)}</a>`)}</div>`;
  return html`<header class="title"><h1>Events, meets and teams</h1></header>
    <div class="two"><section><h2>Short course yards</h2>${eventLinks('Y')}</section>
      <section><h2>Long course meters</h2>${eventLinks('L')}</section></div>
    <section><div class="head"><h2>Meets</h2><label>Season <select id="browse-season" data-view="season">${options(seasons.map((y) => [y, seasonName(y)]), season)}</select></label></div>
      <div class="scroll"><table><thead><tr><th>Date</th><th>Meet</th><th>Where</th><th>Course</th><th class="n">Swims</th></tr></thead><tbody>
      ${store.meets.filter((m) => seasonOf(m.start) === season).reverse().map((m) => html`<tr><td>${day(m.start)}</td><td><a href="#meet-${m.id}">${m.name}</a></td>
        <td>${m.city}, ${m.state}</td><td>${m.course === 'Y' ? 'Yards' : 'Meters'}</td><td class="n">${store.swimsAt.get(m.id)?.length ?? 0}</td></tr>`)}</tbody></table></div></section>
    <section><h2>Teams</h2><div class="states">${Object.keys(store.regions).sort().map((code) => html`<div><h3>${code}</h3>
      ${store.teams.filter((t) => t.state === code).map((t) => html`<p>${teamLink(t)}</p>`)}</div>`)}</div></section>`;
}

// ---------- one event ----------

export function eventPage(store, event, gender, view) {
  const all = ranking(store, event, gender);
  const rows = all.filter(({ best: { swimmer: s } }) => (!view.grad || s.grad === Number(view.grad)) && (!view.state || s.state === view.state));
  const shown = rows.slice(0, view.all ? 100 : 20);
  const cuts = store.program.cuts[gender][event];
  return html`<header class="title"><div><h1>${people(gender)[0].toUpperCase()}${people(gender).slice(1)}’s ${eventName(event, false)}</h1>
      <p>${count(all.length, 'swimmer')} with a time in ${courseName(parseEvent(event).course)}.</p></div></header>
    <div class="filters">
      <label>Event <select id="event-pick" data-go="event">${eventOptions(store.events, event)}</select></label>
      <label>Gender <select id="event-gender" data-go="gender">${options(GENDERS, gender)}</select></label>
      <label>Class <select id="event-grad" data-view="grad">${options([['', 'All'], ...[2027, 2028, 2029, 2030].map((y) => [y, y])], view.grad ?? '')}</select></label>
      <label>State <select id="event-state" data-view="state">${options([['', 'All'], ...Object.keys(store.regions).sort().map((c) => [c, c])], view.state ?? '')}</select></label>
    </div>
    <div class="two">
      <section><h2>How times progress by grade</h2><p class="lead">Each swimmer’s fastest time in each grade. A younger swimmer near the top line is ahead of schedule.</p><div class="chart" id="grades"></div>
        <p class="legend"><span style="--c:var(--s1)">Fastest 10%</span><span style="--c:var(--s2)">Middle swimmer</span></p></section>
      <section><h2>Spread of best times</h2><p class="lead">${cuts ? `${all.filter((l) => l.best.time <= cuts[2]).length} of ${all.length} would score at our conference meet (${clock(cuts[2])} or faster).` : 'Number of swimmers in each range.'}</p>
        ${all.length ? histogram(all.map((l) => l.best.time), clock) : ''}</section>
    </div>
    <section><h2>Rankings</h2>${rows.length ? html`<div class="scroll"><table class="ranks"><thead><tr><th class="n">Rank</th><th>Swimmer</th><th class="n">Class</th><th>State</th><th class="n">Time</th><th class="n">Drop this season</th><th>Our conference</th><th>Meet</th><th><span class="sr">Shortlist</span></th></tr></thead><tbody>
      ${shown.map((line) => {
        const s = line.best.swimmer;
        const final = finalFor(store, event, gender, line.best.time);
        return html`<tr><td class="n">${1 + rows.findIndex((r) => r.best.time === line.best.time)}</td><td>${swimmerLink(s)}</td><td class="n">${s.grad}</td><td>${s.state}</td>
          <td class="n"><b>${clock(line.best.time)}</b></td><td class="n">${line.drop.season ? `−${seconds(line.drop.season)} s` : ''}</td>
          <td>${final && html`<span class="final f${final}">${final} final</span>`}</td><td><a href="#meet-${line.best.meet.id}">${line.best.meet.name}</a></td><td>${star(s)}</td></tr>`;
      })}</tbody></table></div>${rows.length > shown.length && html`<button class="button quiet" data-set="all" data-value="yes">Show up to 100</button>`}`
      : html`<p class="lead">Nobody in this class and state has swum it. Choose All to widen the list.</p>`}</section>`;
}

export function drawGrades(store, host, event, gender) {
  const grades = gradeBests(store, event, gender);
  if (grades.length < 2) { host.textContent = 'Not enough swims in each grade to compare.'; return; }
  const points = (key) => grades.map((g) => ({ x: g.grade, y: g[key], big: true, title: `${ordinal(g.grade)} grade`, note: count(g.swimmers, 'swimmer') }));
  lineChart(host, {
    label: `${eventName(event)} times by high school grade`, format: clock, xRange: [grades[0].grade - 0.2, grades.at(-1).grade + 0.2],
    xTicks: grades.map((g) => ({ x: g.grade, name: ordinal(g.grade) })),
    series: [{ name: 'Fastest 10%', color: 'var(--s1)', path: 'line', points: points('top') }, { name: 'Middle swimmer', color: 'var(--s2)', path: 'line', points: points('middle') }],
  });
}

// ---------- one team ----------

export function teamPage(store, team, view) {
  const roster = store.swimmers.filter((s) => s.club === team.id || s.hs === team.id).sort((a, b) => scoreOf(store, b) - scoreOf(store, a));
  const gender = view.gender ?? 'F';
  const ids = new Set(roster.map((s) => s.id));
  const tops = store.events.filter((e) => e.endsWith('Y')).map((e) => ranking(store, e, gender).find((l) => ids.has(l.best.swimmer.id))).filter(Boolean);
  const relays = new Map();
  for (const r of store.relaysOfTeam.get(team.id) ?? []) {
    if (r.gender === gender && r.place && !(relays.get(r.event)?.time <= r.time)) relays.set(r.event, r);
  }
  const shown = roster.filter((s) => s.g === gender);
  return html`<header class="title"><div><h1>${team.name}</h1><p>${team.type === 'club' ? 'Club team' : 'High school team'} in ${team.city}, ${team.state}. ${count(roster.length, 'recruit')} in this sample.</p></div></header>
    <div class="filters"><label>Show <select id="team-gender" data-view="gender">${options(GENDERS, gender)}</select></label></div>
    <section><h2>Roster</h2>${shown.length ? html`<table class="stack"><thead><tr><th>Swimmer</th><th class="n">Class</th><th>Best events</th><th class="n">Recruit score</th><th>Status</th></tr></thead><tbody>
      ${shown.map((s) => html`<tr><td>${swimmerLink(s)}</td><td class="n" data-l="Class">${s.grad}</td><td data-l="Best events">${linesOf(store, s).filter((l) => l.event.endsWith('Y')).slice(0, 3).map((l) => `${eventName(l.event)} ${clock(l.best.time)}`).join(', ')}</td>
        <td class="n" data-l="Score">${scoreOf(store, s)}</td><td data-l="Status">${s.commit ? `Committed to ${s.commit}` : 'Uncommitted'}</td></tr>`)}</tbody></table>` : html`<p class="lead">No ${people(gender)} on this team in the sample.</p>`}</section>
    <div class="two"><section><h2>Fastest by event</h2><table><thead><tr><th>Event</th><th>Swimmer</th><th class="n">Time</th></tr></thead><tbody>
      ${tops.map((l) => html`<tr><td><a href="#event-${l.event.toLowerCase()}-${gender.toLowerCase()}">${eventName(l.event)}</a></td><td>${swimmerLink(l.best.swimmer)}</td><td class="n"><b>${clock(l.best.time)}</b></td></tr>`)}</tbody></table></section>
    <section><h2>Best relays</h2>${relays.size ? [...relays.values()].map((r) => relayBlock(r)) : html`<p class="lead">No relays: a team needs four swimmers at the same meet.</p>`}</section></div>`;
}

const relayBlock = (r) => html`<div class="relay"><p><b>${clock(r.time)}</b> ${eventName(r.event)}, <a href="#meet-${r.meet.id}">${r.meet.name}</a></p>
  <ol>${r.members.map((s, i) => html`<li>${swimmerLink(s)} ${clock(r.legs[i])}</li>`)}</ol></div>`;

// ---------- one meet ----------

const POINTS = [20, 17, 16, 15, 14, 13, 12, 11, 9, 7, 6, 5, 4, 3, 2, 1];

function teamScores(store, meet) {
  const team = meet.kind === 'high school' ? 'hs' : 'club';
  const scores = { M: new Map(), F: new Map() };
  const add = (g, id, n) => scores[g].set(id, (scores[g].get(id) ?? 0) + n);
  for (const x of store.swimsAt.get(meet.id)) if (x.round !== 'P' && x.place && x.place <= 16) add(x.swimmer.g, x.swimmer[team], POINTS[x.place - 1]);
  for (const r of store.relaysAt.get(meet.id) ?? []) if (r.place && r.place <= 16) add(r.gender, r.team.id, 2 * POINTS[r.place - 1]);
  return scores;
}

export function meetPage(store, meet, view) {
  const swims = store.swimsAt.get(meet.id) ?? [];
  const gender = view.gender ?? 'F';
  const events = store.events.filter((e) => swims.some((x) => x.event === e && x.swimmer.g === gender));
  const entered = (e) => swims.filter((x) => x.event === e && x.swimmer.g === gender).length;
  const event = events.includes(view.event) ? view.event : [...events].sort((a, b) => entered(b) - entered(a))[0];
  const field = swims.filter((x) => x.event === event && x.swimmer.g === gender);
  const drops = swims.filter((x) => x.place && x.seed && x.round !== 'F' && x.time < x.seed).sort((a, b) => (b.seed - b.time) / b.seed - (a.seed - a.time) / a.seed).slice(0, 6);
  const scores = meet.kind !== 'open' && meet.kind !== 'national' && [...teamScores(store, meet)[gender]].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const relays = (store.relaysAt.get(meet.id) ?? []).filter((r) => r.gender === gender);
  return html`<header class="title"><div><h1>${meet.name}</h1><p>${day(meet.start, false)} to ${day(meet.end)} in ${meet.city}, ${meet.state}. ${courseName(meet.course)[0].toUpperCase()}${courseName(meet.course).slice(1)}, ${count(swims.length, 'swim')}.</p></div></header>
    <div class="filters"><label>Gender <select id="meet-gender" data-view="gender">${options(GENDERS, gender)}</select></label>
      <label>Event <select id="meet-event" data-view="event">${eventOptions(events, event)}</select></label></div>
    ${['F', 'T', 'P'].flatMap((round) => (round === 'F' ? [1, 2] : [0]).map((heat) => {
      const rows = field.filter((x) => x.round === round && (!heat || x.heat === heat)).sort((a, b) => (a.place || 999) - (b.place || 999));
      return rows.length > 0 && html`<section><h2>${eventName(event)}, ${roundName(rows[0])}</h2><div class="scroll"><table class="results-table"><thead><tr><th class="n">Place</th><th>Swimmer</th><th class="n">Class</th><th>Team</th><th class="n">Seed</th><th class="n">Time</th><th class="n">Against seed</th><th>${round === 'F' ? 'Lane' : 'Heat, lane'}</th><th>Splits</th></tr></thead><tbody>
        ${rows.map((x) => html`<tr><td class="n">${x.place || 'DQ'}</td><td>${swimmerLink(x.swimmer)}</td><td class="n">${x.swimmer.grad}</td><td>${teamLink(store.teamById.get(meet.kind === 'high school' ? x.swimmer.hs : x.swimmer.club))}</td>
          <td class="n">${x.seed ? clock(x.seed) : 'NT'}</td><td class="n"><b>${x.place ? clock(x.time) : 'DQ'}</b></td><td class="n">${x.seed && x.place ? `${x.time <= x.seed ? '−' : '+'}${seconds(Math.abs(x.time - x.seed))}` : ''}</td>
          <td>${round === 'F' ? x.lane : `${x.heat}, ${x.lane}`}</td><td class="laps">${x.splits.length > 8 ? html`<details><summary>${x.splits.length} splits</summary>${x.splits.map(clock).join('  ')}</details>` : x.splits.map(clock).join('  ')}</td></tr>`)}</tbody></table></div></section>`;
    }))}
    <div class="two">${scores && scores.length > 0 && html`<section><h2>Team scores</h2><table class="drops"><tbody>${scores.map(([id, n]) => html`<tr><td>${teamLink(store.teamById.get(id))}</td><td><span class="bar"><i style="width:${(70 * n) / scores[0][1]}%"></i>${n}</span></td></tr>`)}</tbody></table></section>`}
      ${drops.length > 0 && html`<section><h2>Biggest drops at this meet</h2><table><tbody>${drops.map((x) => html`<tr><td>${swimmerLink(x.swimmer)}</td><td>${eventName(x.event)}</td><td class="n"><b>${clock(x.time)}</b></td><td class="n">−${seconds(x.seed - x.time)} s</td></tr>`)}</tbody></table></section>`}</div>
    ${relays.length > 0 && html`<section><h2>Relays</h2>${[...new Set(relays.map((r) => r.event))].map((e) => html`<h3>${eventName(e)}</h3><div class="scroll"><table><thead><tr><th class="n">Place</th><th>Team</th><th class="n">Time</th><th>Swimmers and splits</th></tr></thead><tbody>
      ${relays.filter((r) => r.event === e).sort((a, b) => (a.place || 99) - (b.place || 99)).map((r) => html`<tr><td class="n">${r.place || 'DQ'}</td><td>${teamLink(r.team)}</td><td class="n"><b>${r.place ? clock(r.time) : 'DQ'}</b></td><td>${r.members.map((s, i) => `${fullName(s)} ${clock(r.legs[i])}`).join(', ')}</td></tr>`)}</tbody></table></div>`)}</section>`}`;
}
