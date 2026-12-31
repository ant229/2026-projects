import { html } from '../format.js';

export function coachPage(store, current) {
  const { conferences, teams, teamById } = store.college;
  const team = teamById.get(current);
  return html`<header class="title"><div><h1>Pick a coach</h1>
      <p>This menu is for the demo. In the real product, a coach’s own account opens Roster builder, and swimmers never see it.</p></div></header>
    ${team && html`<p class="actions">You are viewing as ${team.coach}, ${team.name}. <button class="button quiet" data-do="leave">Stop viewing as this coach</button></p>`}
    <div class="two">${conferences.map((conference) => html`<section><h2>${conference.name}</h2><ul class="choices">
      ${teams.filter((t) => t.conference === conference.id).map((t) => html`<li><button data-do="coach" data-id="${t.id}" aria-current="${t === team}">
        <b>${t.coach}</b> <span>${t.name}${t === team && ', viewing now'}</span></button></li>`)}</ul></section>`)}</div>`;
}
