import { canRecruit, isFull, onRoster } from '../planner.js';
import { coachTeam, shortlist } from '../saved.js';
import { eventName, fullName, html } from '../format.js';

export const teamLink = (team) => html`<a href="#team-${team.id}">${team.name}</a>`;
export const swimmerLink = (s) => html`<a class="person" href="#swimmer-${s.id}">${fullName(s)}</a>`;

export function star(s, words = false) {
  const on = shortlist.has(s.id);
  return html`<button class="star ${words ? 'button' : ''}" data-star="${s.id}" aria-pressed="${on}" aria-label="${on ? 'Remove' : 'Add'} ${fullName(s)} ${on ? 'from' : 'to'} shortlist">
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="m12 3 2.7 5.8 6.3.8-4.6 4.3 1.2 6.3L12 17.1l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z"/></svg>${words && html`<span>${on ? 'On shortlist' : 'Add to shortlist'}</span>`}</button>`;
}

/** Only a coach sees this, and not for a swimmer who has promised to go elsewhere. */
export function rosterButton(store, s) {
  if (!coachTeam || !canRecruit(store, s)) return null;
  const on = onRoster(store, s);
  const full = !on && isFull(store, s);
  return html`<button class="button quiet roster-add" id="roster-${s.id}" data-do="roster" data-id="${s.id}" aria-pressed="${on}" aria-label="${on ? 'Remove' : 'Add'} ${fullName(s)} ${on ? 'from' : 'to'} potential roster" ${full ? 'disabled' : ''}>${on ? 'On potential roster' : full ? 'Potential roster is full' : 'Add to potential roster'}</button>`;
}

export const points = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
export const listed = (events) => events.map((e) => eventName(e)).join(', ');
export const roundName = (swim) => ({ P: 'prelims', T: 'timed final', F: swim.heat === 2 ? 'B final' : 'A final' })[swim.round];
export const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
export const placeText = (swim) => (swim.place ? `${ordinal(swim.place)}, ${roundName(swim)}` : `Disqualified, ${roundName(swim)}`);

export function eventOptions(events, current) {
  const group = (course, label) => {
    const own = events.filter((e) => e.endsWith(course));
    return own.length > 0 && html`<optgroup label="${label}">${own.map((e) => html`<option value="${e}" ${e === current ? 'selected' : ''}>${eventName(e)}</option>`)}</optgroup>`;
  };
  return html`${group('Y', 'Short course yards')}${group('L', 'Long course meters')}`;
}
export const options = (pairs, current) =>
  pairs.map(([value, name]) => html`<option value="${value}" ${String(value) === String(current) ? 'selected' : ''}>${name}</option>`);
