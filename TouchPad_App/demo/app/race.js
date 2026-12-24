// The pool. Eight swimmers at their best times, frozen at the moment the fastest one touches.

import { clock, eventName, fullName, html, parseEvent } from './format.js';
import { lineOf } from './data.js';

const LANES = [4, 5, 3, 6, 2, 7, 1, 8]; // fastest in the middle, as at a real meet

/** The event most of the top results share, so they can be raced against each other. */
export function raceEvent(store, rows, wanted) {
  const top = rows.slice(0, 8);
  if (wanted) return wanted;
  const votes = new Map();
  for (const { swimmer, matches } of top) {
    for (const event of store.events) if (lineOf(store, swimmer, event)) votes.set(event, (votes.get(event) ?? 0) + 1);
    for (const line of matches) votes.set(line.event, (votes.get(line.event) ?? 0) + 1.5);
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function race(store, rows, event) {
  const field = rows.slice(0, 24).map((r) => lineOf(store, r.swimmer, event)).filter(Boolean)
    .slice(0, 8).sort((a, b) => a.best.time - b.best.time);
  if (field.length < 2) return '';
  const { distance, course } = parseEvent(event);
  const pool = course === 'L' ? 50 : 25;
  const unit = course === 'L' ? 'm' : 'yd';
  const win = field[0].best.time;
  const lanes = field.map((line, i) => {
    const behind = distance * (1 - win / line.best.time);
    return { lane: LANES[i], line, behind, at: 100 * Math.max(0, 1 - behind / pool) };
  }).sort((a, b) => a.lane - b.lane);
  return html`<figure class="race">
    <figcaption><b>${eventName(event)}, last ${course === 'L' ? '50 meters' : '25 yards'}.</b> If these swimmers raced at their best times, this is the moment ${fullName(field[0].best.swimmer)} touches.</figcaption>
    <div class="pool">${lanes.map(({ lane, line, behind, at }) => {
      const s = line.best.swimmer;
      return html`<a class="lane" href="#swimmer-${s.id}" aria-label="Lane ${lane}, ${fullName(s)}, ${clock(line.best.time)}">
        <span class="block">${lane}</span>
        <span class="who">${fullName(s)}</span>
        <span class="water"><i class="swim" style="--at:${at.toFixed(1)}%">${SWIMMER}</i>
          ${behind > 0 && html`<em class="${at < 45 ? 'after' : ''}" style="--at:${at.toFixed(1)}%">${behind.toFixed(1)} ${unit}</em>`}</span>
        <span class="wall"></span>
        <span class="clock">${clock(line.best.time)}</span></a>`;
    })}</div></figure>`;
}

// A freestyler from above: wake, kicking legs, body, one arm reaching for the wall.
const SWIMMER = html`<svg viewBox="0 0 92 28" width="92" height="28" aria-hidden="true">
  <path d="M0 9q14 5 34 3M0 19q14-5 34-3" stroke="#fff" stroke-opacity=".55" stroke-width="2" fill="none"/>
  <path d="M30 12 46 13M30 17 46 15.5" stroke="#e9b48c" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M44 10.5q12-3 22 0l2 3.5-2 3.5q-10 3-22 0z" fill="#12222c"/>
  <path d="M64 11.5 78 8l13 3" stroke="#e9b48c" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M63 18q-4 7-14 6" stroke="#e9b48c" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <ellipse cx="73" cy="14.5" rx="6" ry="4.8" fill="#ffd21f"/></svg>`;
