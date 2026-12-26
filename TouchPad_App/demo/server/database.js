// Connects to PostgreSQL. On Vercel, the Supabase integration sets the addresses.

import { readFileSync } from 'node:fs';
import pg from 'pg';

const authority = readFileSync(new URL('../db/supabase-ca.crt', import.meta.url), 'utf8');

/** `purpose` is "serve" for the running site or "load" for filling the database, which needs a connection that lasts. */
export function databaseAddress(purpose = 'serve') {
  const { POSTGRES_URL, POSTGRES_URL_NON_POOLING } = process.env;
  return (purpose === 'load' && POSTGRES_URL_NON_POOLING) || POSTGRES_URL || null;
}

export function connectionSettings(address) {
  const url = new URL(address);
  // An sslmode in the address would replace the certificate check below.
  url.search = '';
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  return { connectionString: url.href, connectionTimeoutMillis: 8000, ssl: local ? false : { ca: authority } };
}

/** Run `work` inside one transaction, and undo it all if anything fails. */
export async function transaction(address, mode, work) {
  const client = new pg.Client(connectionSettings(address));
  // Without a listener, a connection dropped between queries would stop the whole server.
  client.on('error', (error) => console.error('Database connection lost:', error.message));
  await client.connect();
  try {
    await client.query(`BEGIN ${mode}`);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } finally {
    await client.end(); // closing without COMMIT rolls back
  }
}
