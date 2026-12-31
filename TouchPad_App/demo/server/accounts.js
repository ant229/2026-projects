// Coach accounts: who is asking, and what they have saved. Every function that touches a coach's data takes
// the session code from the cookie, never a coach or team sent by the page.
//
// checkPassword() is the only part that knows how a coach proves who they are. A SwimCloud sign-in would
// replace it, and invitations, and hand the coach's id to startSession().

import { createHmac } from 'node:crypto';
import { databaseAddress, transaction } from './database.js';
import { hashCode, hashPassword, LONGEST, newCode, passwordMatches, SHORTEST } from './passwords.js';
import { Refusal } from './request.js';

export const SESSION_DAYS = 30;
export const TRIES = { pair: 5, visitor: 20, email: 50 }; // in 15 minutes: one visitor on one email, one visitor, one email
export const MOST_RECRUITS = 1000;
const LARGEST_PLAN = 20_000;
const WRONG = 'That email and password do not match an account.';
const OLD_LINK = 'This link has been used or is more than 7 days old. Ask the person who invited you for a new one.';

const inDatabase = (work) => transaction(databaseAddress(), '', work);
const first = async (client, sql, values) => (await client.query(sql, values)).rows[0] ?? null;
const text = (value, longest) => (typeof value === 'string' && value.length <= longest ? value : '');

// ---------- signing in ----------

/** Counts this try before the password is looked at, so guesses sent together cannot all slip through. */
async function countTry(email, visitor) {
  const waiting = await inDatabase(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('accounts.tries'))");
    await client.query("DELETE FROM accounts.tries WHERE tried_at < now() - interval '1 day'");
    const now = await first(client,
      `SELECT count(*) FILTER (WHERE visitor = $1 AND email = $2)::int AS pair, count(*) FILTER (WHERE visitor = $1)::int AS visitor,
         count(*) FILTER (WHERE email = $2)::int AS email
       FROM accounts.tries WHERE tried_at > now() - interval '15 minutes'`, [visitor, email]);
    if (Object.keys(TRIES).some((kind) => now[kind] >= TRIES[kind])) return true;
    await client.query('INSERT INTO accounts.tries (visitor, email) VALUES ($1, $2)', [visitor, email]);
    return false;
  });
  if (waiting) throw new Refusal(429, 'Too many tries. Wait 15 minutes, then try again.');
}

/** Gives the coach's id, or refuses without saying whether the email or the password was wrong. */
async function checkPassword({ email, password }, ip) {
  const address = text(email, 254).trim().toLowerCase();
  const typed = text(password, LONGEST);
  if (!address || !typed) throw new Refusal(400, 'Type your email and password.');
  // The database address holds a password of its own, so these hashes cannot be turned back without it.
  const keyed = (value) => createHmac('sha256', databaseAddress()).update(value).digest('hex').slice(0, 32);
  const [who, visitor] = [keyed(address), keyed(ip)];
  await countTry(who, visitor);
  const coach = await inDatabase((client) => first(client, 'SELECT id, password_hash FROM accounts.coaches WHERE email = $1', [address]));
  if (!await passwordMatches(typed, coach?.password_hash)) throw new Refusal(401, WRONG);
  await inDatabase((client) => client.query('DELETE FROM accounts.tries WHERE visitor = $1 AND email = $2', [visitor, who]));
  return coach.id;
}

/** Gives the code for the coach's cookie. Only its hash is kept. */
async function startSession(client, coachId) {
  const code = newCode();
  await client.query('DELETE FROM accounts.sessions WHERE expires_at < now()');
  await client.query(`INSERT INTO accounts.sessions (code_hash, coach_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`,
    [hashCode(code), coachId]);
  return code;
}

export async function signIn(typed, ip) {
  const coachId = await checkPassword(typed, ip);
  return inDatabase((client) => startSession(client, coachId));
}

export const signOut = (session) => inDatabase((client) => client.query('DELETE FROM accounts.sessions WHERE code_hash = $1', [hashCode(session)]));

// ---------- invitations ----------

const INVITED = `SELECT c.id, c.email, c.name, c.team FROM accounts.invitations i JOIN accounts.coaches c ON c.id = coach_id
  WHERE code_hash = $1 AND expires_at > now()`;

/** Who an invitation is for. */
export async function readInvitation(code) {
  const coach = await inDatabase((client) => first(client, INVITED, [hashCode(text(code, 100))]));
  if (!coach) throw new Refusal(410, OLD_LINK);
  const { email, name, team } = coach;
  return { email, name, team };
}

/** Sets the password, uses up the link, and signs out anyone still signed in with the old password. */
export async function acceptInvitation({ code, password }) {
  const typed = text(password, LONGEST);
  if (typed.length < SHORTEST) throw new Refusal(400, `Use a password of ${SHORTEST} to ${LONGEST} characters.`);
  await readInvitation(code); // before the slow part, so made-up codes cost little
  const hash = await hashPassword(typed);
  return inDatabase(async (client) => {
    const used = await first(client, 'DELETE FROM accounts.invitations WHERE code_hash = $1 AND expires_at > now() RETURNING coach_id', [hashCode(code)]);
    if (!used) throw new Refusal(410, OLD_LINK);
    await client.query('UPDATE accounts.coaches SET password_hash = $2 WHERE id = $1', [used.coach_id, hash]);
    await client.query('DELETE FROM accounts.sessions WHERE coach_id = $1', [used.coach_id]);
    return startSession(client, used.coach_id);
  });
}

// ---------- what a coach has saved ----------

const signedIn = (client, session) => first(client, `SELECT c.id, c.email, c.name, c.team FROM accounts.sessions s JOIN accounts.coaches c ON c.id = coach_id
  WHERE code_hash = $1 AND expires_at > now()`, [hashCode(session)]);

/** The signed-in coach with their potential recruits and plans, or null. */
export async function readAccount(session) {
  if (!session) return null;
  return inDatabase(async (client) => {
    const coach = await signedIn(client, session);
    if (!coach) return null;
    const recruits = (await client.query('SELECT swimmer_id FROM accounts.recruits WHERE coach_id = $1 ORDER BY saved_at, swimmer_id', [coach.id])).rows;
    const plans = (await client.query('SELECT name, plan FROM accounts.plans WHERE coach_id = $1', [coach.id])).rows;
    return { coach, recruits: recruits.map((r) => r.swimmer_id), plans: Object.fromEntries(plans.map((p) => [p.name, p.plan])) };
  });
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isSwimmer = (id) => /^[1-9]\d{0,8}$/.test(id);

function checkChanges({ recruits = {}, plans = {} }) {
  const fine = isObject(recruits) && isObject(plans)
    && Object.entries(recruits).every(([id, on]) => isSwimmer(id) && typeof on === 'boolean')
    && Object.entries(plans).every(([name, plan]) => /^[FM]20\d\d$/.test(name) && isObject(plan) && JSON.stringify(plan).length <= LARGEST_PLAN);
  if (!fine) throw new Refusal(400, 'Touchpad could not save that change.');
  const ids = (wanted) => Object.keys(recruits).filter((id) => recruits[id] === wanted).map(Number);
  return { added: ids(true), removed: ids(false), plans: Object.entries(plans) };
}

/**
 * Saves only what changed: { coach: their id, recruits: { swimmerId: true or false }, plans: { name: plan } }.
 * Saying the same thing twice does no harm, so the page can send it again when it did not hear back.
 */
export async function saveChanges(session, changes) {
  const { added, removed, plans } = checkChanges(changes);
  await inDatabase(async (client) => {
    const coach = session ? await signedIn(client, session) : null;
    // Another tab can have signed in as someone else since this page opened.
    if (!coach || coach.id !== changes.coach) throw new Refusal(401, 'You are signed out.');
    await client.query('SELECT 1 FROM accounts.coaches WHERE id = $1 FOR UPDATE', [coach.id]); // one save at a time, so the limit holds
    await client.query('DELETE FROM accounts.recruits WHERE coach_id = $1 AND swimmer_id = ANY($2)', [coach.id, removed]);
    await client.query('INSERT INTO accounts.recruits (coach_id, swimmer_id) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING', [coach.id, added]);
    const { saved } = await first(client, 'SELECT count(*)::int AS saved FROM accounts.recruits WHERE coach_id = $1', [coach.id]);
    if (saved > MOST_RECRUITS) throw new Refusal(400, `A list holds up to ${MOST_RECRUITS} swimmers.`);
    for (const [name, plan] of plans) {
      await client.query('INSERT INTO accounts.plans VALUES ($1, $2, $3) ON CONFLICT (coach_id, name) DO UPDATE SET plan = excluded.plan', [coach.id, name, JSON.stringify(plan)]);
    }
  });
}
