import {
  classRank, finalFor, finishRank, halves, linesOf, lineOf, scoreOf, seasonBests, similarSplits,
} from '../data.js';
import { lineChart } from '../charts.js';
import {
  clock, count, day, eventName, fullName, height, html, parseEvent, people, seasonName, seasonOf, seconds,
} from '../format.js';
import { canRecruit, planOf } from '../planner.js';
import { coachTeam } from '../saved.js';
import { eventOptions, placeText, star, teamLink } from './shared.js';

const change = (cs, unit = ' s') => (cs === 0 ? 'even' : `${cs < 0 ? '−' : '+'}${seconds(Math.abs(cs))}${unit}`);

export function swimmerPage(store, s, view) {
  const lines = linesOf(store, s);
  const line = lineOf(store, s, view.event) ?? lines.find((l) => l.event.endsWith('Y')) ?? lines[0];
  view.event = line.event;
  const swim = line.swims.find((x) => x.id === view.swim) ?? line.best;
  const facts = [
    ['High school class', s.grad], ['Home', `${s.city}, ${s.state}`], ['Club', teamLink(store.teamById.get(s.club))],
    ['High school', teamLink(store.teamById.get(s.hs))], ['GPA', s.gpa.toFixed(2)], ['Interested in', s.major],
    ['Height', height(s.cm)], ['Status', s.commit ? `Committed to ${s.commit}` : 'Uncommitted'],
  ];
  return html`<header class="title">
      <div><h1>${fullName(s)}</h1><p>${s.g === 'M' ? 'Men' : 'Women'}’s ${lines.filter((l) => l.event.endsWith('Y')).slice(0, 3).map((l) => eventName(l.event)).join(', ')}</p></div>
      <div class="score"><b>${scoreOf(store, s)}</b><span>recruit score<br>average of best 3 events, out of 1,000</span></div>
      ${coachTeam > 0 && canRecruit(store, s) && html`<button class="button" data-do="try" data-id="${s.id}">${planOf(store, s.g).recruits.includes(s.id) ? 'Open in What if' : 'Try in What if'}</button>`}
      ${star(s, true)}
    </header>
    <dl class="facts">${facts.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
    <section><h2>Best times</h2>${bestTimes(store, s, lines, view.event)}</section>
    <section class="pick"><label for="swimmer-event">Event to study</label>
      <select id="swimmer-event" data-view="event">${eventOptions(lines.map((l) => l.event), view.event)}</select></section>
    <section><h2>${eventName(line.event)} progression</h2><p class="lead">${progressText(store, line)}</p>
      <div class="chart" id="progress"></div></section>
    <div class="two">
      <section><h2>Time drops by season</h2>${seasonTable(line, seasonOf(store.asOf))}</section>
      <section><h2>${eventName(line.event)} races</h2>${raceTable(line, swim, view)}</section>
    </div>
    <section id="splits"><h2>Split analysis</h2>${splitAnalysis(store, line, swim)}</section>
    ${relayTable(store, s)}
    <p><a class="button quiet" href="#search" data-ask="Swimmers similar to ${fullName(s)}">Find similar ${people(s.g)}</a></p>`;
}

function bestTimes(store, s, lines, current) {
  const table = (course) => {
    const own = lines.filter((l) => l.event.endsWith(course));
    if (!own.length) return '';
    return html`<div><h3>${course === 'Y' ? 'Short course yards' : 'Long course meters'}</h3><div class="scroll"><table>
      <thead><tr><th>Event</th><th class="n">Best</th><th class="n">Season drop</th><th class="n">Points</th>${course === 'Y' && html`<th>Our conference</th>`}</tr></thead>
      <tbody>${own.map((l) => {
        const final = finalFor(store, l.event, s.g, l.best.time);
        return html`<tr class="${l.event === current ? 'on' : ''}"><td><button class="link" data-set="event" data-value="${l.event}">${eventName(l.event, false)}</button></td>
          <td class="n"><b>${clock(l.best.time)}</b></td><td class="n">${l.drop.season ? change(-l.drop.season) : ''}</td><td class="n">${l.points}</td>
          ${course === 'Y' && html`<td>${final ? html`<span class="final">${final} final</span>` : ''}</td>`}</tr>`;
      })}</tbody></table></div></div>`;
  };
  return html`<div class="two">${table('Y')}${table('L')}</div>`;
}

function progressText(store, line) {
  const { best, drop, swims } = line;
  const rank = classRank(store, line);
  const parts = [`Best of ${clock(best.time)} on ${day(best.date)}, from ${count(swims.length, 'race')}.`];
  if (drop.career > 0) parts.push(`That is ${seconds(drop.career)} seconds faster than their best in ${seasonName(seasonOf(swims[0].date))}.`);
  if (rank !== null) parts.push(`Faster than ${rank}% of the class of ${best.swimmer.grad} in this sample.`);
  return parts.join(' ');
}

export function drawProgress(store, host, line) {
  const time = (iso) => Date.parse(iso);
  const first = seasonOf(line.swims[0].date);
  const last = seasonOf(store.asOf);
  let record = Infinity;
  const records = [];
  for (const swim of line.swims) if (swim.time < record) { record = swim.time; records.push(swim); }
  const { g } = line.best.swimmer;
  const cuts = store.program.cuts[g][line.event] ?? [];
  lineChart(host, {
    label: `Every ${eventName(line.event)} by date, with a line through each new best time`,
    format: clock, xRange: [time(`${first}-09-01`), time(store.asOf) + 12 * 86400000],
    xTicks: Array.from({ length: last - first + 1 }, (_, i) => ({ x: time(`${first + i}-09-01`), name: seasonName(first + i), anchor: 'start' })),
    marks: cuts.map((y, i) => ({ y, name: `Our conference ${'ABC'[i]} final ${clock(y)}` })),
    series: [
      { name: 'Best time', color: 'var(--s1)', path: 'step', points: [...records, { date: store.asOf, time: record }].map((x) => ({ x: time(x.date), y: x.time, hidden: true })) },
      { name: 'Race', color: 'var(--s1)', path: 'none', points: line.swims.map((x) => ({
        x: time(x.date), y: x.time, big: records.includes(x), faint: !records.includes(x),
        title: x.meet.name, note: `${day(x.date)}${records.includes(x) ? ', best time' : ''}` })) },
    ],
  });
}

function seasonTable(line, now) {
  const seasons = seasonBests(line);
  const most = Math.max(...seasons.map((s) => Math.abs(s.change ?? 0)), 1);
  return html`<table class="drops"><thead><tr><th>Season</th><th class="n">Best</th><th>Change from the season before</th></tr></thead><tbody>
    ${seasons.map(({ year, swim, change: c }) => html`<tr><td>${seasonName(year)}${year === now ? ' so far' : ''}</td><td class="n"><b>${clock(swim.time)}</b></td>
      <td>${c === null ? 'First season' : html`<span class="bar ${c > 0 ? 'worse' : ''}"><i style="width:${(60 * Math.abs(c)) / most}%"></i>${change(c)}</span>`}</td></tr>`)}
  </tbody></table>`;
}

function raceTable(line, current, view) {
  const all = [...line.swims].reverse();
  const shown = view.all ? all : all.slice(0, 7);
  return html`<table><thead><tr><th>Date</th><th>Meet</th><th>Place</th><th class="n">Time</th></tr></thead><tbody>
    ${shown.map((x) => html`<tr class="${x === current ? 'on' : ''}"><td>${day(x.date)}</td><td><a href="#meet-${x.meet.id}">${x.meet.name}</a></td>
      <td>${placeText(x)}</td><td class="n">${x.splits.length ? html`<button class="link" data-set="swim" data-value="${x.id}" data-scroll="splits" aria-label="Splits for ${clock(x.time)}">${clock(x.time)}</button>` : clock(x.time)}</td></tr>`)}
  </tbody></table>${all.length > shown.length && html`<button class="button quiet" data-set="all" data-value="yes">Show all ${all.length} races</button>`}`;
}

/** Long races are grouped so there are never more than a dozen rows. */
function groupLegs(legs) {
  const size = Math.ceil(legs.length / 12);
  const out = [];
  for (let i = 0; i < legs.length; i += size) out.push(legs.slice(i, i + size).reduce((a, b) => a + b, 0));
  return { size, legs: out };
}

function splitAnalysis(store, line, swim) {
  if (!swim.splits.length) return html`<p class="lead">A 50 has no splits in this data. Pick a longer event above.</p>`;
  const { stroke, distance } = parseEvent(line.event);
  const others = similarSplits(store, swim);
  const own = groupLegs(swim.splits);
  const typical = others && groupLegs(others).legs;
  const gaps = typical ? own.legs.map((leg, i) => Math.round(leg - typical[i])) : [];
  const most = Math.max(...gaps.map(Math.abs), 10);
  const { front, back } = halves(swim);
  const rank = finishRank(store, line);
  const imStrokes = ['Fly', 'Back', 'Breast', 'Free'];
  let total = 0;
  const rows = own.legs.map((leg, i) => {
    total += leg;
    const end = Math.min(distance, (i + 1) * own.size * 50);
    const name = stroke === 'im' ? `${imStrokes[Math.floor((i * 4) / own.legs.length)]} to ${end}` : `${i * own.size * 50}–${end}`;
    const gap = gaps[i];
    return html`<tr><td>${name}</td><td class="n"><b>${clock(leg)}</b></td><td class="n">${clock(total)}</td>
      ${typical && html`<td class="gap"><span class="${gap > 0 ? 'slow' : 'fast'}"><i style="width:${(66 * Math.abs(gap)) / most}%"></i><em>${change(gap, '')}</em></span></td>`}</tr>`;
  });
  const best = gaps.length ? gaps.indexOf(Math.min(...gaps)) : -1;
  const story = [`${clock(swim.time)} at the ${swim.meet.name}, ${day(swim.date)}.`];
  if (stroke === 'im' && best >= 0) story.push(`Compared with similar swimmers, the ${imStrokes[Math.floor((best * 4) / own.legs.length)].toLowerCase()} leg is their strongest.`);
  if (stroke !== 'im') {
    story.push(`Out in ${clock(front)} and back in ${clock(back)}.`);
    if (rank !== null) story.push(rank >= 50 ? `Over recent races they finish better than ${rank}% of the field.` : `Over recent races they fade more than ${100 - rank}% of the field.`);
  }
  return html`<p class="lead">${story.join(' ')}</p>
    <table class="splits"><thead><tr><th>Lap</th><th class="n">Split</th><th class="n">Total</th>${typical && html`<th class="mid">Against similar swimmers<small><span>faster</span><span>slower</span></small></th>`}</tr></thead><tbody>${rows}</tbody></table>
    ${typical && html`<p class="note">Similar swimmers are the 25 ${people(swim.swimmer.g)} with the closest best times. Their splits are scaled to the same final time, so this shows pacing only.</p>`}`;
}

function relayTable(store, s) {
  const legs = [...(store.relaysOfSwimmer.get(s.id) ?? [])].reverse().slice(0, 6);
  if (!legs.length) return '';
  return html`<section><h2>Recent relay legs</h2><div class="scroll"><table><thead><tr><th>Relay</th><th>Leg</th><th class="n">Split</th><th>Team</th><th>Meet</th></tr></thead><tbody>
    ${legs.map((r) => {
      const strokes = ['back', 'breast', 'fly', 'free'];
      return html`<tr><td>${eventName(r.event)}</td><td>${['Leadoff', 'Second', 'Third', 'Anchor'][r.leg]}${r.event.includes('medley') ? `, ${strokes[r.leg]}` : ''}</td>
        <td class="n"><b>${clock(r.legs[r.leg])}</b></td><td>${teamLink(r.team)}</td><td><a href="#meet-${r.meet.id}">${r.meet.name}</a></td></tr>`;
    })}</tbody></table></div></section>`;
}
