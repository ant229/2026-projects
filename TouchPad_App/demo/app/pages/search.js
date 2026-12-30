import { chips, isEmpty, reason, search } from '../filters.js';
import { scoreOf } from '../data.js';
import { clock, count, day, eventName, html } from '../format.js';
import { recent } from '../saved.js';
import { options, rosterButton, star, swimmerLink } from './shared.js';

// Coaches ask for exact things, so every example has numbers in it.
export const EXAMPLES = [
  'Uncommitted women under 1:55 in the 200 free who dropped 2 seconds this season',
  'Men under 29.5 in the second 50 of a 100 breaststroke',
  'Class of 2028 men under 48 in the 100 free',
  'Texas or Florida men under 21.5 in the 50 free',
  'Women under 2:08 in the 200 IM with a breast leg under 38',
  'Uncommitted men under 4:40 in the 500 free, GPA 3.5 or higher',
];
const PAGE = 25;
const SORT_NAMES = { time: 'Fastest', points: 'Strongest times', similar: 'Closest match', finish: 'Strongest finish', drop: 'Biggest drop', score: 'Recruit score', gpa: 'GPA' };

export function askPanel(state) {
  const past = recent.filter((q) => !EXAMPLES.includes(q) && q !== state.question).slice(0, 2);
  return html`<div class="ideas"><span>Try</span>${[...past, ...EXAMPLES.filter((q) => q !== state.question)].slice(0, 3)
    .map((q) => html`<button data-ask="${q}">${q}</button>`)}</div>`;
}

const retry = ({ canRetry, problem }) => canRetry && html`${problem} <button class="link" data-retry>Ask again</button>`;

export const missingPage = (kind) => html`<header class="title"><div><h1>${kind === 'compare' ? 'Nothing to compare' : `No such ${kind}`}</h1>
  <p>This link points to something that is not in the sample data. Search above, or <a href="#browse">browse events, meets and teams</a>.</p></div></header>`;

/**
 * Search, and list the ways its results can be sorted as [value, name].
 * Clock times only compare within one event, so mixed results are ranked by points instead.
 */
export function sortedSearch(store, f) {
  let found = search(store, f);
  const events = new Set(found.rows.map((r) => r.matches[0]?.event));
  const oneEvent = events.size === 1;
  if (found.sort === 'time' && !oneEvent) found = search(store, { ...f, sort: 'points' });
  const several = found.rows[0]?.matches.length > 1;
  const offered = {
    time: oneEvent, points: !oneEvent || several, similar: Boolean(f.similarTo),
    finish: found.sort === 'finish' || f.wants.some((w) => w.finish), drop: true, score: true, gpa: true,
  };
  const sorts = Object.entries(SORT_NAMES).filter(([key]) => offered[key] || key === found.sort)
    .map(([key, name]) => [key, key === 'time' && several ? `Fastest ${eventName([...events][0])}` : name]);
  return { ...found, sorts };
}

export function resultsPage(store, state) {
  if (state.reading) {
    return html`<section class="band" role="status"><h2>Claude is reading your question</h2>
      <p class="lead">Touchpad did not know what to do with: ${state.unread.join(', ')}. If Claude takes too long, the search runs without those words.</p>
      <p class="actions"><button class="button quiet" data-skip>Search without them now</button></p>
      <div class="bones">${Array.from({ length: 8 }, () => html`<i></i>`)}</div></section>`;
  }
  const { filters: f, unread, corrected } = state;
  // Listing every swimmer would look like an answer when nothing was understood.
  if (isEmpty(f) && unread.length) {
    return html`<section class="band" role="alert"><h2>Touchpad could not turn that into a search</h2>
      <p class="lead">It did not understand: ${unread.join(', ')}. Name an event, a time, a class year, a state or a GPA, or pick one of the examples above.</p>${retry(state)}</section>`;
  }
  const { rows, sort, since, sorts } = sortedSearch(store, f);
  const shown = rows.slice(0, state.shown ?? f.limit ?? PAGE);
  const missing = f.states.filter((code) => !store.regions[code]);
  return html`<section class="band results">
      <div class="found"><h2 role="status">${rows.length ? count(rows.length, 'swimmer') : 'No swimmers fit all of this'}</h2>
        ${rows.length > 1 && html`<label>Sort by <select id="sort" data-sort>${options(sorts, sort)}</select></label>`}</div>
      <div class="chips" aria-label="Filters in this search">${chips(f, store).map((chip, i) => html`<button data-chip="${i}" aria-label="Remove filter: ${chip.words}">${chip.words}<span aria-hidden="true">×</span></button>`)}</div>
      ${corrected.length > 0 && html`<p class="note">Read ${corrected.map(([typed, readAs]) => `“${typed}” as “${readAs}”`).join(', ')}.</p>`}
      ${unread.length > 0 && html`<p class="warn" role="alert"><b>Not used in this search:</b> ${unread.join(', ')}. ${state.readBy === 'claude' ? 'The data has nothing to match this.' : 'Try saying it another way.'} ${retry(state)}</p>`}
      ${missing.length > 0 && html`<p class="warn" role="alert">The sample data has no swimmers from ${missing.join(', ')}. It covers ${Object.keys(store.regions).join(', ')}.</p>`}
      ${rows.length ? table(store, shown, since) : html`<p class="lead">${noGaps(store, f) ? `${store.program.name} already has two returning scorers in every event.` : 'Remove a filter above to widen the search.'}</p>`}
      ${rows.length > shown.length && html`<button class="button quiet" data-more="${shown.length + PAGE}">Show ${Math.min(PAGE, rows.length - shown.length)} more</button>`}
    </section>`;
}

const noGaps = (store, f) => f.needs && (f.gender ? [f.gender] : ['M', 'F']).every((g) => !store.gaps[g].length);

/** One column per requirement, headed by its event when every row answers it with the same one. */
function timeColumns(rows) {
  return rows[0].matches.map((_, i) => {
    const events = new Set(rows.map((r) => r.matches[i].event));
    return events.size === 1 ? eventName([...events][0]) : null;
  });
}

function table(store, rows, since) {
  const columns = timeColumns(rows);
  const mixed = columns.length > 1 ? 'Event' : 'Best matching event';
  return html`<div class="fit"><table class="list"><thead><tr><th>Swimmer</th>${columns.map((name) => html`<th>${name ?? mixed}</th>`)}<th class="n">Recruit score</th><th class="n">GPA</th><th>Status</th><th><span class="sr">Potential roster</span></th><th><span class="sr">Shortlist</span></th></tr></thead><tbody>
    ${rows.map(({ swimmer: s, matches, wants }) => html`<tr>
      <td class="who">${swimmerLink(s)}<small>${s.grad}, ${s.state}, ${store.teamById.get(s.club).name}</small></td>
      ${matches.map((line, i) => html`<td class="time" data-l="${eventName(line.event)}">${timeCell(store, line, wants[i], since, !columns[i])}</td>`)}
      <td class="n" data-l="Score">${scoreOf(store, s)}</td><td class="n" data-l="GPA">${s.gpa.toFixed(2)}</td>
      <td class="status">${s.commit ? `Committed to ${s.commit}` : 'Uncommitted'}</td>
      <td class="join">${rosterButton(store, s)}</td><td class="pin">${star(s)}</td></tr>`)}
  </tbody></table></div>`;
}

/** The time that answers the question: the split when one was asked for, otherwise the best time. */
function timeCell(store, line, want, since, named) {
  const { split, best } = line;
  const event = named && html`<span class="event">${eventName(line.event)}</span>`;
  if (split) {
    return html`${split.parts.map((part) => html`<b>${clock(part.time)}</b> <span>${part.name}</span> `)}${event}
      <small>in a ${clock(split.swim.time)} on ${day(split.swim.date)}</small>`;
  }
  return html`<b>${clock(best.time)}</b> ${event}<small>${reason(store, line, want, since)}</small>`;
}
