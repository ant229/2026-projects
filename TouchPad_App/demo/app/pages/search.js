import { chips, reason, search, SORT_TEXT } from '../filters.js';
import { scoreOf } from '../data.js';
import { clock, count, eventName, html } from '../format.js';
import { race, raceEvent } from '../race.js';
import { recent } from '../saved.js';
import { star, swimmerLink } from './shared.js';

export const EXAMPLES = [
  'Uncommitted women under 1:55 in the 200 free who dropped time this season',
  'Who fills our gaps? GPA 3.5 or higher',
  'Junior men under 48 in the 100 free and 1:45 in the 200 free',
  'Women who close hard in the 500 free',
  'Biggest time drops in the 100 fly this season, class of 2029',
  'Texas or Florida sprinters under 22 in the 50 free, at least 6\'0"',
];

export function askPanel(state) {
  const past = recent.filter((q) => !EXAMPLES.includes(q) && q !== state.question).slice(0, 2);
  return html`<div class="ideas">${[...past, ...EXAMPLES.filter((q) => q !== state.question)].slice(0, 5)
    .map((q) => html`<button data-ask="${q}">${q}</button>`)}</div>`;
}

const READ_BY = {
  claude: 'Claude read this question.',
  rules: 'The built-in reader understood every word, so Claude was not needed.',
  fallback: 'The built-in reader handled this question, without Claude.',
};

export function resultsPage(store, state) {
  if (state.reading) {
    return html`<section class="band" role="status"><h2>Claude is reading your question</h2>
      <p class="lead">The built-in reader did not know every word. This usually takes a few seconds.</p>
      <div class="bones">${Array.from({ length: 8 }, () => html`<i></i>`)}</div></section>`;
  }
  const { filters: f, unread } = state;
  const { rows, sort, since } = search(store, f);
  const shown = rows.slice(0, state.shown ?? f.limit ?? 10);
  const single = f.wants.length === 1 && f.wants[0].events.length === 1 ? f.wants[0].events[0] : null;
  const event = rows.length ? raceEvent(store, rows, single) : null;
  const missing = f.states.filter((code) => !store.regions[code]);
  return html`${event && race(store, rows, event)}
    <section class="band results">
      <div class="found"><h2 role="status">${rows.length ? `${count(rows.length, 'swimmer')} ${rows.length === 1 ? 'fits' : 'fit'}` : 'No swimmers fit all of this'}</h2>
        <p>${rows.length > 1 ? `${SORT_TEXT[sort][0].toUpperCase()}${SORT_TEXT[sort].slice(1)}. ` : ''}${READ_BY[state.readBy]}</p></div>
      ${unread.length > 0 && html`<p class="warn" role="alert"><b>Not used in this search:</b> ${unread.join(', ')}. ${state.readBy === 'fallback' ? 'Try saying it another way.' : 'The data has nothing to match this.'}</p>`}
      ${missing.length > 0 && html`<p class="warn" role="alert">The sample data has no swimmers from ${missing.join(', ')}. It covers ${Object.keys(store.regions).join(', ')}.</p>`}
      <div class="chips" aria-label="Filters in this search">${chips(f, store).map((chip, i) => html`<button data-chip="${i}" aria-label="Remove filter: ${chip.words}">${chip.words}<span aria-hidden="true">×</span></button>`)}</div>
      ${rows.length ? table(store, shown, since) : html`<p class="lead">Remove a filter above to widen the search.</p>`}
      ${rows.length > shown.length && html`<button class="button quiet" data-more="${shown.length + 15}">Show ${Math.min(15, rows.length - shown.length)} more</button>`}
    </section>`;
}

function table(store, rows, since) {
  return html`<table class="cards"><thead><tr><th><span class="sr">Shortlist</span></th><th>Swimmer</th><th>Why they fit</th><th class="n">Recruit score</th><th class="n">GPA</th><th>Status</th></tr></thead><tbody>
    ${rows.map(({ swimmer: s, matches, wants }) => html`<tr>
      <td class="pin">${star(s)}</td>
      <td class="who">${swimmerLink(s)}<small>${s.grad}, ${s.state}. ${store.teamById.get(s.club).name}</small></td>
      <td class="why">${matches.map((line, i) => html`<div><b>${clock(line.best.time)}</b><span>${eventName(line.event)}<small>${reason(store, line, wants[i], since)}</small></span></div>`)}</td>
      <td class="n" data-l="Score">${scoreOf(store, s)}</td><td class="n" data-l="GPA">${s.gpa.toFixed(2)}</td>
      <td class="status">${s.commit ? `Committed to ${s.commit}` : 'Uncommitted'}</td></tr>`)}
  </tbody></table>`;
}
