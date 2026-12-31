// Finding potential recruits from the Roster builder page: by name, by a question, or from a short list.

import { linesOf, scoreOf } from '../data.js';
import { clean, isEmpty, search } from '../filters.js';
import { clock, count, eventName, fullName, html, people } from '../format.js';
import { available, bestRecruits, starred } from '../planner.js';
import { readQuestion } from '../reader.js';
import { listed, points } from './shared.js';

const SHOWN = 6;

export function addRecruit(store, now, view) {
  const started = starred(store, now.gender, now.grad).length > 0;
  return html`<section><h2>${started ? 'Add another potential recruit' : 'Add a potential recruit'}</h2>
    <form id="add-recruit"><label class="sr" for="recruit-name">Swimmer’s name, or what you need</label>
      <input id="recruit-name" type="search" value="${view.typed ?? ''}" placeholder="A name, or “under 1:52 in the 200 free”" autocomplete="off" maxlength="300" enterkeyhint="done"><button class="button">Add</button></form>
    <div id="found-recruits">${foundRecruits(store, now, view.typed ?? '')}</div></section>`;
}

export function named(store, { gender, grad, plan }, typed) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return available(store, gender, grad, plan).filter((s) => words.every((w) => fullName(s).toLowerCase().includes(w)))
    .sort((a, b) => scoreOf(store, b) - scoreOf(store, a)).slice(0, SHOWN);
}

const about = (s, detail) => `${s.grad}, ${s.state}, ${detail}`;
export const strongest = (store, s) => linesOf(store, s).filter((l) => l.event.endsWith('Y')).slice(0, 2).map((l) => `${eventName(l.event)} ${clock(l.best.time)}`).join(', ');
const choices = (rows) => html`<ul class="choices">${rows.map(([s, detail]) => html`<li><button data-do="add" data-id="${s.id}" aria-label="Add ${fullName(s)}"><b>${fullName(s)}</b> <span>${detail}</span></button></li>`)}</ul>`;

export function foundRecruits(store, now, typed) {
  if (!typed.trim()) return suggested(store, now);
  const byName = named(store, now, typed);
  return byName.length ? choices(byName.map((s) => [s, about(s, strongest(store, s))])) : fitting(store, now, typed);
}

/** The same filters as the main search, kept to swimmers this plan can add. */
function fitting(store, { gender, grad, plan }, typed) {
  const { filters, unread } = readQuestion(typed, store);
  const f = clean(filters, store);
  if (isEmpty(f)) return html`<p class="lead">Nobody by that name in the class of ${grad} is free to add. You can also type a time, event, state or GPA.</p>`;
  if (f.gender && f.gender !== gender) return html`<p class="lead">This plan is for the ${people(gender)}’s team. Change Team above to look for ${people(f.gender)}.</p>`;
  if (f.grads.length && !f.grads.includes(grad)) return html`<p class="lead">This plan is for the class of ${grad}. Use the bar at the top to change class.</p>`;
  const free = new Set(available(store, gender, grad, plan));
  const rows = search(store, { ...f, gender, grads: [grad] }).rows.filter((row) => free.has(row.swimmer));
  return html`<p class="lead">${count(rows.length, 'swimmer fits', 'swimmers fit')}${rows.length > SHOWN && `. These are the first ${SHOWN}`}.${unread.length > 0 && ` Not used: ${unread.join(', ')}.`}</p>
    ${choices(rows.slice(0, SHOWN).map(({ swimmer: s, matches }) => [s, about(s, matches.map((l) => `${eventName(l.event)} ${clock(l.split?.time ?? l.best.time)}`).join(', '))]))}
    ${rows.length > SHOWN && html`<button class="link" data-ask="${[!f.grads.length && `class of ${grad}`, !f.gender && people(gender), typed].filter(Boolean).join(' ')}">See all of them in search</button>`}`;
}

function suggested(store, now) {
  return html`<h3>Would score most</h3>${choices(bestRecruits(store, now, 5).map(({ recruit, points: n, best }) => [store.swimmerById.get(recruit.id), `${points(n)} points in ${listed(best.map((p) => p.event))}`]))}`;
}
