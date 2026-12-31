// Every page the site can show, for every swimmer, team, meet and event in the data.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linesOf } from '../app/data.js';
import { html } from '../app/format.js';
import { browsePage, eventPage, meetPage, teamPage } from '../app/pages/browse.js';
import { comparePage, programPage, shortlistText } from '../app/pages/program.js';
import { swimmerPage } from '../app/pages/swimmer.js';
import { store } from './helpers.js';

const BROKEN = /undefined|NaN|\bnull\b|Infinity|\[object/;
function complete(page, name) {
  const text = String(page);
  const hole = BROKEN.exec(text);
  assert.equal(hole && text.slice(Math.max(0, hole.index - 80), hole.index + 40), null, name);
}

test('every swimmer page is complete, in each of their events', () => {
  for (const s of store.swimmers) for (const { event } of linesOf(store, s)) complete(swimmerPage(store, s, { event }), `swimmer ${s.id}, ${event}`);
});

test('every team, meet and event page is complete, for both genders', () => {
  for (const gender of ['F', 'M']) {
    for (const team of store.teams) complete(teamPage(store, team, { gender }), `team ${team.id}`);
    for (const meet of store.meets) complete(meetPage(store, meet, { gender }), `meet ${meet.id}`);
    for (const event of store.events) for (const state of ['', 'OH', 'CA']) complete(eventPage(store, event, gender, { state }), `${event} ${state}`);
    complete(programPage(store, { gender }), 'program');
  }
  for (const season of [undefined, 2023, 2024, 2025, 2026]) complete(browsePage(store, { season }), `browse ${season}`);
});

test('any two or three swimmers can be compared, even with no event in common', () => {
  for (let i = 0; i < 300; i++) {
    const at = (n) => store.swimmers[(i * n + n) % store.swimmers.length];
    const some = [...new Set([at(1), at(7), ...(i % 2 ? [at(13)] : [])])];
    if (some.length > 1) complete(comparePage(store, some, {}), some.map((s) => s.id).join());
  }
});

test('a copied shortlist has the same number of columns in every row', () => {
  const rows = shortlistText(store, store.swimmers.slice(0, 50).map((s) => s.id)).split('\n').map((row) => row.split('\t').length);
  assert.deepEqual([rows.length, ...new Set(rows)], [51, 7]);
});

test('text from people is shown as text, never run', () => {
  assert.equal(String(html`<p title="${'"><script>'}">${['<b>', 0, false, null]}</p>`), '<p title="&#34;&#62;&#60;script&#62;">&#60;b&#62;0</p>');
});
