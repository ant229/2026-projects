// What happens when a coach signs in, sets a password or signs out.

import { access, ask, sendChanges, signedIn, signOut } from './account.js';
import { SHORTEST } from './pages/coach.js';
import { account, countUnsent } from './saved.js';

const $ = (id) => document.getElementById(id);
let code = '';

/** Takes the one-time code out of the address, so it does not stay in the browser's history. */
export function takeInvitation() {
  const found = location.hash.match(/^#join-([0-9a-f]+)$/)?.[1];
  if (!found) return;
  code = found;
  history.replaceState(null, '', '#join');
  access.invitation = { state: 'loading' };
}

/** Asks who the link is for, once there is a page to say it on. */
export async function openInvitation(show) {
  if (access.invitation.state === 'loading') await readInvitation(show);
}

async function readInvitation(show) {
  access.invitation = { state: 'loading' };
  show();
  try {
    access.invitation = { state: 'ready', ...(await ask('POST', 'api/join', { code })).invited };
  } catch (error) {
    access.invitation = { state: error.status === 410 ? 'used' : 'failed', reason: error.message };
  }
  show();
}

export function listenForAccounts(page, getStore, show) {
  /** Runs one request for a form or button. What was typed stays, and a second press while it runs does nothing. */
  async function run(button, busy, work) {
    if (button.getAttribute('aria-disabled')) return;
    const words = button.textContent;
    button.setAttribute('aria-disabled', 'true');
    button.textContent = busy;
    $('account-problem').textContent = '';
    try {
      await work();
    } catch (error) {
      $('account-problem').textContent = error.message;
      button.textContent = words;
      button.removeAttribute('aria-disabled');
    }
  }
  const arrive = (saved) => {
    signedIn(getStore(), saved);
    location.hash = 'roster';
    show();
  };

  const forms = {
    'sign-in': async () => arrive((await ask('POST', 'api/session', { email: $('email').value, password: $('password').value })).account),
    join: async () => arrive((await ask('POST', 'api/join', { code, password: $('password').value })).account),
  };
  page.addEventListener('submit', (submitted) => {
    const form = submitted.target;
    if (!forms[form.id]) return;
    submitted.preventDefault();
    run(form.querySelector('.button'), form.id === 'join' ? 'Saving your password' : 'Signing in', forms[form.id]);
  });
  page.addEventListener('input', ({ target }) => {
    if (target.id === 'show-password') $('password').type = target.checked ? 'text' : 'password';
    if (target.id === 'password' && $('password-hint')) {
      const missing = SHORTEST - target.value.length;
      $('password-hint').textContent = missing > 0 ? `${missing} more ${missing === 1 ? 'character' : 'characters'} needed.` : 'Long enough.';
    }
  });
  page.addEventListener('click', ({ target }) => {
    const { account: action } = target.dataset;
    if (action === 'retry') readInvitation(show);
    if (action === 'sign-out' || action === 'sign-out-anyway') leave(target, action === 'sign-out-anyway');
  });
  async function leave(button, anyway) {
    await run(button, 'Signing out', async () => {
      if (!anyway && !await sendChanges()) throw new Error('Your last changes are not saved to your account yet.');
      await signOut();
      show();
      page.focus({ preventScroll: true });
    });
    if (!anyway && account && countUnsent()) {
      button.dataset.account = 'sign-out-anyway';
      button.textContent = 'Sign out and lose them';
    }
  }
  addEventListener('hashchange', () => { takeInvitation(); if (getStore()) openInvitation(show); });
}
