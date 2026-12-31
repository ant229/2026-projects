// The sign-in cookie, and answering for every accounts address.

import { report } from './alerts.js';
import { SESSION_DAYS } from './accounts.js';
import { databaseAddress } from './database.js';
import { Refusal, reply } from './request.js';

// "__Host-" makes browsers refuse the cookie unless it is secure and from this site alone. Page scripts cannot read it.
const NAME = '__Host-touchpad';
const cookie = (value, seconds) => ({ 'set-cookie': `${NAME}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Lax` });
export const keepSession = (code) => cookie(code, SESSION_DAYS * 86_400);
export const endSession = () => cookie('', 0);

export const sessionOf = (request) => request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-touchpad=([0-9a-f]{64})(?:;|$)/)?.[1] ?? null;

/** Wraps an accounts address, so each one refuses and fails in the same way. */
export const answering = (work) => async (request) => {
  if (!databaseAddress()) return reply({ error: 'Accounts are not set up on this site.' }, { status: 501 });
  try {
    return await work(request);
  } catch (error) {
    if (error instanceof Refusal) return reply({ error: error.message }, { status: error.status });
    await report('Coach accounts could not be reached', error);
    return reply({ error: 'Accounts can’t be reached right now. Try again in a minute.' }, { status: 503 });
  }
};
