// Fills the database with the sample data. Does nothing when the same data is already there.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { databaseAddress, transaction } from '../server/database.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const STROKES = { free: '1', back: '2', breast: '3', fly: '4', im: '5' };
const BATCH = 10_000;

const rows = (csv) => csv.trim().split('\n').slice(1).map((line) => line.split(','));
const list = (text) => (text ? text.split(' ').map(Number) : []);
const seconds = (hundredths) => hundredths / 100;
const addDays = (iso, days) => new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);

/** `columns` maps each column to its type. The names are fixed in this file, never taken from the data. */
async function insert(client, table, columns, records) {
  const names = Object.keys(columns).join(', ');
  const types = Object.entries(columns).map(([name, type]) => `${name} ${type}`).join(', ');
  for (let i = 0; i < records.length; i += BATCH) {
    await client.query(`INSERT INTO touchpad.${table} (${names}) SELECT ${names} FROM json_to_recordset($1::json) AS r (${types})`,
      [JSON.stringify(records.slice(i, i + BATCH))]);
  }
}

async function fill(client, core, swimsCsv, relaysCsv, version) {
  const meets = new Map(core.meets.map((m) => [m.id, m]));
  await insert(client, 'teams', { id: 'int', name: 'text', kind: 'text', city: 'text', state: 'text' },
    core.teams.map(({ type, ...team }) => ({ ...team, kind: type })));
  await insert(client, 'swimmers', {
    id: 'int', first_name: 'text', last_name: 'text', gender: 'text', gradhs: 'int', state: 'text', city: 'text',
    club_id: 'int', school_id: 'int', gpa: 'numeric', major: 'text', height_cm: 'int', committed_to: 'text',
  }, core.swimmers.map((s) => ({
    id: s.id, first_name: s.first, last_name: s.last, gender: s.g, gradhs: s.grad, state: s.state, city: s.city,
    club_id: s.club, school_id: s.hs, gpa: s.gpa, major: s.major, height_cm: s.cm, committed_to: s.commit,
  })));
  await insert(client, 'meets', {
    id: 'int', name: 'text', startdate: 'date', enddate: 'date', city: 'text', state: 'text', course: 'text', kind: 'text',
  }, core.meets.map(({ start, end, ...meet }) => ({ ...meet, startdate: start, enddate: end })));

  await insert(client, 'results', {
    id: 'int', swimmer_id: 'int', meet_id: 'int', eventdistance: 'int', eventstroke: 'text', eventcourse: 'text', eventround: 'text',
    dateofswim: 'date', heat: 'int', lane: 'int', place: 'int', seedtime: 'numeric', eventtime: 'numeric', laps: 'numeric[]',
  }, rows(swimsCsv).map(([swimmer, meet, event, round, day, heat, lane, place, seed, time, splits], i) => {
    const [distance, stroke, course] = event.split('-');
    return {
      id: i + 1, swimmer_id: +swimmer, meet_id: +meet, eventdistance: +distance, eventstroke: STROKES[stroke], eventcourse: course,
      eventround: round, dateofswim: addDays(meets.get(+meet).start, +day), heat: +heat, lane: +lane, place: +place || null,
      seedtime: seed ? seconds(seed) : null, eventtime: seconds(time), laps: list(splits).map(seconds),
    };
  }));

  const relays = rows(relaysCsv).map(([meet, event, gender, team, place, time, members, legs], i) => {
    const [distance, kind, , course] = event.split('-');
    return {
      id: i + 1, meet_id: +meet, team_id: +team, eventgender: gender, eventdistance: +distance, kind, eventcourse: course,
      place: +place || null, eventtime: seconds(time), members: list(members), legs: list(legs),
    };
  });
  await insert(client, 'relays', {
    id: 'int', meet_id: 'int', team_id: 'int', eventgender: 'text', eventdistance: 'int', kind: 'text', eventcourse: 'text',
    place: 'int', eventtime: 'numeric',
  }, relays);
  await insert(client, 'relay_legs', { relay_id: 'int', leg: 'int', swimmer_id: 'int', legtime: 'numeric' },
    relays.flatMap((r) => r.members.map((swimmer, i) => ({ relay_id: r.id, leg: i + 1, swimmer_id: swimmer, legtime: seconds(r.legs[i]) }))));
  await insert(client, 'dataset', { source: 'text', version: 'text', as_of: 'date', regions: 'jsonb', reference: 'json', college: 'jsonb' },
    [{ source: 'sample', version, as_of: core.asOf, regions: core.regions, reference: core.reference, college: core.college }]);
}

export async function loadDatabase(address) {
  const files = ['db/schema.sql', 'data/core.json', 'data/swims.csv', 'data/relays.csv'].map(read);
  const [schema, core, swims, relays] = files;
  const version = createHash('sha256').update(files.join('\0')).digest('hex').slice(0, 16);
  return transaction(address, '', async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('touchpad.dataset'))"); // two deployments can build at once
    const { rows: [{ found }] } = await client.query("SELECT to_regclass('touchpad.dataset') IS NOT NULL AS found");
    if (found) {
      const { rows: [now] } = await client.query('SELECT source, version FROM touchpad.dataset');
      if (now?.version === version) return 'already up to date';
      if (now && now.source !== 'sample') throw new Error(`The database holds "${now.source}" data. Only sample data is ever replaced`);
      await client.query('DROP SCHEMA touchpad CASCADE');
    }
    await client.query(schema);
    await fill(client, JSON.parse(core), swims, relays, version);
    return 'filled with sample data';
  });
}

/** Apart from the sample data, so a problem with one does not stop the other. Accounts are never replaced. */
export const prepareAccounts = (address) => transaction(address, '', async (client) => {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('accounts'))"); // two deployments can build at once
  await client.query(read('db/accounts.sql'));
});

if (import.meta.filename === process.argv[1]) {
  const address = databaseAddress('load');
  if (!address) throw new Error('Set POSTGRES_URL to the database to fill');
  await prepareAccounts(address);
  console.log('Coach accounts are ready.');
  console.log(`Database ${await loadDatabase(address)}.`);
}
