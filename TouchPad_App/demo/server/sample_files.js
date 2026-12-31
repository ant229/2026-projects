// The three files the page loads, read from the database when there is one.

import { readFile } from 'node:fs/promises';
import { report } from './alerts.js';
import { databaseAddress, transaction } from './database.js';

export const FILES = ['core.json', 'swims.csv', 'relays.csv'];
const KEEP = 60_000;

const EVENT = `eventdistance || '-' || (ARRAY['free', 'back', 'breast', 'fly', 'im'])[eventstroke::int] || '-' || eventcourse`;
const hundredths = (column) => `(${column} * 100)::int`;

const SWIMS = `
  SELECT 'swimmer,meet,event,round,day,heat,lane,place,seed,time,splits' || E'\\n' || string_agg(concat_ws(',',
    swimmer_id, meet_id, ${EVENT}, eventround, dateofswim - startdate, heat, lane, coalesce(place, 0),
    coalesce(${hundredths('seedtime')}::text, ''), ${hundredths('eventtime')},
    array_to_string(ARRAY(SELECT ${hundredths('lap')} FROM unnest(laps) WITH ORDINALITY AS l (lap, n) ORDER BY n), ' ')
  ), E'\\n' ORDER BY r.id) || E'\\n' AS file
  FROM touchpad.results r JOIN touchpad.meets m ON m.id = meet_id`;

const RELAYS = `
  SELECT 'meet,event,gender,team,place,time,swimmers,legs' || E'\\n' || string_agg(concat_ws(',',
    meet_id, eventdistance || '-' || kind || '-relay-' || eventcourse, eventgender, team_id, coalesce(place, 0),
    ${hundredths('eventtime')}, swimmers, legs), E'\\n' ORDER BY id) || E'\\n' AS file
  FROM touchpad.relays JOIN (
    SELECT relay_id, string_agg(swimmer_id::text, ' ' ORDER BY leg) AS swimmers,
      string_agg(${hundredths('legtime')}::text, ' ' ORDER BY leg) AS legs
    FROM touchpad.relay_legs GROUP BY relay_id) l ON relay_id = id`;

const CORE = `
  SELECT json_build_object('asOf', as_of, 'regions', regions, 'reference', reference, 'college', college,
    'teams', (SELECT json_agg(json_build_object('id', id, 'name', name, 'type', kind, 'city', city, 'state', state) ORDER BY id) FROM touchpad.teams),
    'meets', (SELECT json_agg(json_build_object('id', id, 'name', name, 'start', startdate, 'end', enddate, 'city', city,
      'state', state, 'course', course, 'kind', kind) ORDER BY id) FROM touchpad.meets),
    'swimmers', (SELECT json_agg(json_build_object('id', id, 'first', first_name, 'last', last_name, 'g', gender, 'grad', gradhs,
      'state', state, 'city', city, 'club', club_id, 'hs', school_id, 'gpa', gpa, 'major', major, 'cm', height_cm,
      'commit', committed_to) ORDER BY id) FROM touchpad.swimmers)) AS core
  FROM touchpad.dataset`;

export async function readDatabase(address) {
  // One snapshot, so an edit made meanwhile cannot leave the files disagreeing.
  return transaction(address, 'ISOLATION LEVEL REPEATABLE READ READ ONLY', async (client) => {
    const file = async (sql) => Buffer.from((await client.query(sql)).rows[0].file ?? '');
    const swims = await file(SWIMS);
    const relays = await file(RELAYS);
    const row = (await client.query(CORE)).rows[0];
    if (!row || !swims.length || !relays.length) throw new Error('The database has no swims in it');
    // The page compares these sizes with what arrives, to notice a file cut short.
    const core = { ...row.core, bytes: { swims: swims.length, relays: relays.length } };
    return { 'core.json': Buffer.from(JSON.stringify(core)), 'swims.csv': swims, 'relays.csv': relays };
  });
}

async function readBundled() {
  const contents = await Promise.all(FILES.map((name) => readFile(new URL(`../data/${name}`, import.meta.url))));
  return Object.fromEntries(FILES.map((name, i) => [name, contents[i]]));
}

let kept = null;

/** Returns { files, source, problem }. `source` is "database" or "bundled". */
export function sampleFiles() {
  if (kept && Date.now() - kept.at < KEEP) return kept.reading;
  const reading = read();
  kept = { at: Date.now(), reading };
  reading.catch(() => { kept = null; });
  return reading;
}

async function read() {
  const address = databaseAddress();
  if (!address) return { files: await readBundled(), source: 'bundled', problem: null };
  try {
    return { files: await readDatabase(address), source: 'database', problem: null };
  } catch (error) {
    // Free Supabase projects pause when idle. The bundled copy is the same invented sample data, so
    // a demo can go on. Take this out before any real data goes in, or old data could pass for new.
    await report('The database could not be read, so the bundled sample data was used', error);
    return { files: await readBundled(), source: 'bundled', problem: 'The database could not be read' };
  }
}
