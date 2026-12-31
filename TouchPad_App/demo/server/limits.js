// Caps how many questions go to Claude, because each one costs money and nobody signs in yet.

import { createHmac } from 'node:crypto';
import { report } from './alerts.js';
import { databaseAddress, transaction } from './database.js';

export const PER_MINUTE = 10; // for one visitor
export const PER_DAY = 200; // for everyone together

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
let recent = [];

/** Counts in this server's memory. Vercel can run several servers, so on its own this is only a rough limit. */
function countHere(visitor, now) {
  recent = recent.filter((r) => now - r.at < DAY);
  if (recent.length >= PER_DAY) return 'day';
  if (recent.filter((r) => r.visitor === visitor && now - r.at < MINUTE).length >= PER_MINUTE) return 'minute';
  recent.push({ visitor, at: now });
  return null;
}

async function countInDatabase(address, visitor) {
  return transaction(address, '', async (client) => {
    // One at a time, so questions arriving together cannot all slip under the limit.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('touchpad.claude_reads'))");
    await client.query("DELETE FROM touchpad.claude_reads WHERE read_at < now() - interval '1 day'");
    const { rows: [{ today, minute }] } = await client.query(
      `SELECT count(*)::int AS today,
         (count(*) FILTER (WHERE visitor = $1 AND read_at > now() - interval '1 minute'))::int AS minute
       FROM touchpad.claude_reads`, [visitor]);
    if (today >= PER_DAY) return 'day';
    if (minute >= PER_MINUTE) return 'minute';
    await client.query('INSERT INTO touchpad.claude_reads (visitor) VALUES ($1)', [visitor]);
    return null;
  });
}

/** Counts one question. Returns null when it may go ahead, or the limit it hit: "minute" or "day". */
export async function limitReached(ip, secret) {
  const visitor = createHmac('sha256', secret).update(ip).digest('hex').slice(0, 32);
  const here = countHere(visitor, Date.now());
  const address = databaseAddress();
  if (here || !address) return here;
  try {
    return await countInDatabase(address, visitor);
  } catch (error) {
    await report('Claude use could not be counted in the database, so only one server counted it', error);
    return null;
  }
}
