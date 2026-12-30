// Finding potential recruits from the What if page: by name, by a question, or from a short list.

import { linesOf, scoreOf } from '../data.js';
import { clean, isEmpty, search } from '../filters.js';
import { clock, count, eventName, fullName, html, people } from '../format.js';
import { available, bestRecruits } from '../planner.js';
import { readQuestion } from '../reader.js';
import { shortlist } from '../saved.js';
import { listed, points } from './shared.js';

const SHOWN = 6;

export function addRecruit(store, now, view) {
  const started = now.plan.recruits.length > 0;
  return html`<section><h2>${started ? 'Add another potential recruit' : 'Add a potential recruit to see what changes'}</h2>
    <form id="add-recruit"><label class="sr" for="recruit-name">Swimmer’s name, or what you need</label>
      <input id="recruit-name" type="search" value="${view.typed ?? ''}" placeholder="A name, or “under 1:52 in the 200 free”" autocomplete="off" maxlength="300" enterkeyhint="done"><button class="button">Add</button></form>
    <div id="found-recruits">${foundRecruits(store, now, view.typed ?? '')}</div></section>`;
}

export function named(store, { gender, plan }, typed) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return available(store, gender, plan).filter((s) => words.every((w) => fullName(s).toLowerCase().includes(w)))
    .sort((a, b) => scoreOf(store, b) - scoreOf(store, a)).slice(0, SHOWN);
}

const about = (s, detail) => `${s.grad}, ${s.state}, ${detail}`;
const strongest = (store, s) => linesOf(store, s).filter((l) => l.event.endsWith('Y')).slice(0, 2).map((l) => `${eventName(l.event)} ${clock(l.best.time)}`).join(', ');
const choices = (rows) => html`<ul class="choices">${rows.map(([s, detail]) => html`<li><button data-do="add" data-id="${s.id}" aria-label="Add ${fullName(s)}"><b>${fullName(s)}</b> <span>${detail}</span></button></li>`)}</ul>`;

export function foundRecruits(store, now, typed) {
  if (!typed.trim()) return suggested(store, now);
  const byName = named(store, now, typed);
  return byName.length ? choices(byName.map((s) => [s, about(s, strongest(store, s))])) : fitting(store, now, typed);
}

/** The same filters as the main search, kept to swimmers this plan can add. */
function fitting(store, { gender, plan }, typed) {
  const { filters, unread } = readQuestion(typed, store);
  const f = clean(filters, store);
  if (isEmpty(f)) return html`<p class="lead">Nobody by that name is free to add. You can also type a time, event, class, state or GPA.</p>`;
  if (f.gender && f.gender !== gender) return html`<p class="lead">This plan is for the ${people(gender)}’s team. Change Team above to look for ${people(f.gender)}.</p>`;
  const free = new Set(available(store, gender, plan));
  const rows = search(store, { ...f, gender }).rows.filter((row) => free.has(row.swimmer));
  return html`<p class="lead">${count(rows.length, 'swimmer fits', 'swimmers fit')}${rows.length > SHOWN && `. These are the first ${SHOWN}`}.${unread.length > 0 && ` Not used: ${unread.join(', ')}.`}</p>
    ${choices(rows.slice(0, SHOWN).map(({ swimmer: s, matches }) => [s, about(s, matches.map((l) => `${eventName(l.event)} ${clock(l.split?.time ?? l.best.time)}`).join(', '))]))}
    ${rows.length > SHOWN && html`<button class="link" data-ask="${f.gender ? typed : `${people(gender)} ${typed}`}">See all of them in search</button>`}`;
}

function suggested(store, now) {
  const starred = available(store, now.gender, now.plan).filter((s) => shortlist.has(s.id));
  return html`<div class="two"><div><h3>Would score most</h3>${choices(bestRecruits(store, now, 5).map(({ recruit, points: n, best }) => [store.swimmerById.get(recruit.id), `${points(n)} points in ${listed(best.map((p) => p.event))}`]))}</div>
    ${starred.length > 0 && html`<div><h3>From your shortlist</h3>${choices(starred.map((s) => [s, strongest(store, s)]))}</div>`}</div>`;
}
