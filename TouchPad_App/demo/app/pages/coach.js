import { html, count } from '../format.js';
import { account, coachTeam, countUnsent } from '../saved.js';

export const SHORTEST = 12; // the server checks this too

const problem = html`<p class="problem" id="account-problem" role="alert"></p>`;
const teamName = (store, id) => store.college.teamById.get(id)?.name;

export function coachPage(store, { available, signedOut }) {
  if (account && !signedOut) return accountPage(store);
  if (!available) {
    return html`<header class="title"><div><h1>Pick a coach</h1>
      <p>This menu is for the demo. In the real product, a coach’s own account opens Roster builder, and swimmers never see it.</p></div></header>${sampleCoaches(store)}`;
  }
  return html`<header class="title"><div><h1>Sign in</h1><p>Your potential recruits and lineups are saved to your account.</p></div></header>
    <form id="sign-in" class="account">
      <label for="email">Email</label><input id="email" type="email" autocomplete="username" required maxlength="254" value="${account?.coach.email ?? ''}">
      <label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required maxlength="200">
      ${problem}<button class="button">Sign in</button></form>
    <p class="note">Accounts are by invitation. If you forgot your password, ask the person who invited you for a new link.</p>
    ${account && html`<p class="actions"><button class="button quiet" data-account="sign-out-anyway">Sign out and lose unsaved changes</button></p>`}
    ${!account && html`<section><h2>Look around as a sample coach</h2><p class="lead">These coaches are invented, and anything you save stays in this browser.</p>${sampleCoaches(store)}</section>`}`;
}

const accountPage = (store) => html`<header class="title"><div><h1>${account.coach.name}</h1><p>${teamName(store, coachTeam)}. Signed in as ${account.coach.email}.</p></div></header>
  <p class="actions"><a class="button" href="#roster">Open Roster builder</a> <button class="button quiet" data-account="sign-out">Sign out</button></p>${problem}`;

function sampleCoaches(store) {
  const { conferences, teams, teamById } = store.college;
  const team = teamById.get(coachTeam);
  return html`${team && html`<p class="actions">You are viewing as ${team.coach}, ${team.name}. <button class="button quiet" data-do="leave">Stop viewing as this coach</button></p>`}
    <div class="two">${conferences.map((conference) => html`<section><h2>${conference.name}</h2><ul class="choices">
      ${teams.filter((t) => t.conference === conference.id).map((t) => html`<li><button data-do="coach" data-id="${t.id}" aria-current="${t === team}">
        <b>${t.coach}</b> <span>${t.name}${t === team && ', viewing now'}</span></button></li>`)}</ul></section>`)}</div>`;
}

/** Where an invitation link leads. */
export function joinPage(store, invitation) {
  const { state, reason, name, email, team } = invitation;
  const title = (heading, words) => html`<header class="title"><div><h1>${heading}</h1><p>${words}</p></div></header>`;
  if (state === 'loading') return html`<div role="status">${title('Opening your invitation', 'This takes a few seconds.')}</div>`;
  if (state === 'missing') return title('Open your invitation again', 'For safety, the link’s code is not kept when this page is reloaded. Use the link you were sent.');
  if (state === 'used') return html`${title('This link no longer works', reason)}<p class="actions"><a class="button" href="#coach">Sign in</a></p>`;
  if (state === 'failed') return html`${title('Your invitation did not open', reason)}<p class="actions"><button class="button" data-account="retry">Try again</button></p>`;
  return html`${title(`Welcome, ${name}`, `Set a password to open your ${teamName(store, team) ?? 'team'} account.`)}
    <form id="join" class="account">
      <label for="email">Email</label><input id="email" type="email" autocomplete="username" readonly value="${email}">
      <label for="password">New password</label><input id="password" type="password" autocomplete="new-password" required minlength="${SHORTEST}" maxlength="200" aria-describedby="password-hint">
      <p class="note" id="password-hint">At least ${SHORTEST} characters. A few unrelated words work well.</p>
      <label class="check"><input type="checkbox" id="show-password"> Show password</label>
      ${problem}<button class="button">Save password and sign in</button></form>`;
}

/** Above every page, only while something the coach did is not in their account yet. */
export function unsavedLine({ signedOut, trouble }) {
  const waiting = countUnsent();
  if (!account || (!signedOut && !trouble)) return '';
  if (signedOut) return String(html`You were signed out. <a href="#coach">Sign in</a> to save ${waiting ? count(waiting, 'change') : 'your work'}.`);
  return String(html`${trouble} ${waiting ? `${count(waiting, 'change')} kept in this browser, not saved to your account yet.` : 'This is the last copy kept in this browser.'}`);
}
