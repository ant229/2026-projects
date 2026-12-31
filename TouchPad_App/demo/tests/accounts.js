// Coach accounts, against a real database and through the site's own addresses. tests/server.test.js runs these,
// because they need its database after the sample data is in.

import assert from 'node:assert/strict';
import * as join from '../api/join.js';
import * as saved from '../api/saved.js';
import * as session from '../api/session.js';
import { MOST_RECRUITS, TRIES } from '../server/accounts.js';
import { transaction } from '../server/database.js';
import { prepareAccounts } from '../scripts/load_database.js';

const PASSWORD = 'lane four at dawn';

export async function accountTests(t, address) {
  const sql = (text, values) => transaction(address, '', async (client) => (await client.query(text, values)).rows);
  const send = async (route, method, body, { cookie, ip = '9.9.9.9', type = 'application/json', database = address } = {}) => {
    if (database) process.env.POSTGRES_URL = database; else delete process.env.POSTGRES_URL;
    const headers = { 'x-real-ip': ip, ...(body !== undefined && { 'content-type': type }), ...(cookie && { cookie }) };
    const response = await route[method](new Request('https://site/api', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
    return { status: response.status, set: response.headers.get('set-cookie'), body: await response.json() };
  };
  const invite = async (email, name = 'Dana Reyes', team = 'Hallam Valley University') =>
    (await sql('SELECT accounts.invite($1, $2, $3) AS link', [email, name, team]))[0].link.match(/^\/#join-([0-9a-f]{64})$/)[1];
  const cookieOf = ({ set }) => set.split(';')[0];
  const enter = async (email, team) => {
    const answer = await send(join, 'POST', { code: await invite(email, 'Coach', team), password: PASSWORD });
    return { cookie: cookieOf(answer), coach: answer.body.account.coach };
  };
  const read = async (who) => (await send(session, 'GET', undefined, who)).body.account;
  const save = (who, change) => send(saved, 'PATCH', { coach: who.coach.id, ...change }, who);

  await sql('DROP SCHEMA IF EXISTS accounts CASCADE');
  await prepareAccounts(address);

  await t.test('an invitation sets a password once, and the cookie is out of reach of scripts and other sites', async () => {
    const code = await invite(' Dana@School.edu ');
    assert.deepEqual((await send(join, 'POST', { code })).body.invited, { email: 'dana@school.edu', name: 'Dana Reyes', team: 1 });
    assert.equal((await send(join, 'POST', { code, password: 'short' })).status, 400);
    const answer = await send(join, 'POST', { code, password: PASSWORD });
    assert.equal(answer.body.account.coach.team, 1);
    for (const part of ['__Host-', 'Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/']) assert.ok(answer.set.includes(part), part);
    assert.equal((await send(join, 'POST', { code, password: 'another long password' })).status, 410);
    assert.equal((await send(join, 'POST', { code })).status, 410);
  });

  await t.test('two people opening one link together: only one gets in', async () => {
    const code = await invite('race@school.edu');
    const answers = await Promise.all([1, 2].map(() => send(join, 'POST', { code, password: PASSWORD })));
    assert.deepEqual(answers.map((a) => a.status).sort(), [200, 410]);
  });

  await t.test('an expired link and a made-up team are refused', async () => {
    const code = await invite('late@school.edu');
    await sql("UPDATE accounts.invitations SET expires_at = now() - interval '1 second'");
    assert.equal((await send(join, 'POST', { code })).status, 410);
    await assert.rejects(invite('x@school.edu', 'X', 'Nowhere State'), /no college team called/);
  });

  await t.test('signs in with the right password only, and says the same for an unknown email', async () => {
    const good = await send(session, 'POST', { email: 'DANA@school.edu ', password: PASSWORD });
    assert.equal(good.status, 200);
    const wrong = await send(session, 'POST', { email: 'dana@school.edu', password: `${PASSWORD}!` });
    const unknown = await send(session, 'POST', { email: 'nobody@school.edu', password: PASSWORD });
    assert.equal(wrong.status, 401);
    assert.deepEqual([wrong.status, wrong.body], [unknown.status, unknown.body]);
    // Invited, but no password set yet.
    assert.equal((await send(session, 'POST', { email: 'late@school.edu', password: PASSWORD })).status, 401);
    assert.equal(wrong.set, null);
  });

  await t.test('guesses sent together stop at the limit, without locking the coach out elsewhere', async () => {
    const guess = (password, ip) => send(session, 'POST', { email: 'dana@school.edu', password }, { ip });
    const answers = await Promise.all(Array.from({ length: TRIES.pair + 3 }, (_, i) => guess(`guess number ${i}`, '6.6.6.6')));
    assert.equal(answers.filter((a) => a.status === 401).length, TRIES.pair);
    assert.equal((await guess(PASSWORD, '6.6.6.6')).status, 429);
    assert.equal((await guess(PASSWORD, '7.7.7.7')).status, 200);
  });

  await t.test('saves only to the coach who is signed in, whatever the page claims', async () => {
    const a = await enter('a@school.edu');
    const b = await enter('b@school.edu', 'Wexmoor University');
    assert.notEqual(a.coach.team, b.coach.team);
    assert.equal((await save(a, { recruits: { 12: true, 40: true }, plans: { F2027: { recruits: [12] } } })).status, 200);
    assert.deepEqual((await read(b)).recruits, []);
    assert.equal((await save({ ...b, coach: a.coach }, { recruits: { 12: false } })).status, 401); // b's cookie, a's id
    assert.equal((await send(saved, 'PATCH', { coach: a.coach.id, recruits: { 12: false } })).status, 401); // no cookie
    assert.equal((await save(b, { team: a.coach.team, recruits: { 12: false } })).status, 200);
    const { coach, recruits, plans } = await read(a);
    assert.deepEqual([recruits, plans], [[12, 40], { F2027: { recruits: [12] } }]);
    assert.deepEqual(Object.keys(coach).sort(), ['email', 'id', 'name', 'team']);
    assert.equal((await read(b)).coach.team, b.coach.team);
  });

  await t.test('sending a change twice does no harm, and removing works', async () => {
    const who = await enter('twice@school.edu');
    for (const _ of [1, 2]) await save(who, { recruits: { 5: true, 6: true } });
    await save(who, { recruits: { 5: false } });
    assert.deepEqual((await read(who)).recruits, [6]);
  });

  await t.test('refuses anything that is not a list or a plan', async () => {
    const who = await enter('odd@school.edu');
    const bad = [
      { recruits: { '1; DROP TABLE accounts.coaches': true } }, { recruits: { 5: 'yes' } }, { recruits: { 99999999999: true } }, { recruits: [5] },
      { plans: { team: {} } }, { plans: { F2027: [] } }, { plans: { F2027: { note: 'x'.repeat(21_000) } } }, { recruits: null },
      { recruits: Object.fromEntries(Array.from({ length: MOST_RECRUITS + 1 }, (_, i) => [i + 1, true])) },
    ];
    for (const change of bad) assert.equal((await save(who, change)).status, 400, JSON.stringify(change).slice(0, 60));
    assert.equal((await send(saved, 'PATCH', { coach: who.coach.id }, { ...who, type: 'text/plain' })).status, 415);
    assert.deepEqual((await read(who)).recruits, []);
  });

  await t.test('signing out, an old session and a password reset each end access', async () => {
    const who = await enter('out@school.edu');
    await send(session, 'DELETE', undefined, who);
    assert.equal(await read(who), null);

    const old = await enter('old@school.edu');
    await sql("UPDATE accounts.sessions SET expires_at = now() - interval '1 second' WHERE coach_id = $1", [old.coach.id]);
    assert.equal(await read(old), null);
    assert.equal((await save(old, { recruits: { 5: true } })).status, 401);

    const before = await enter('reset@school.edu');
    await save(before, { recruits: { 7: true } });
    const after = await enter('reset@school.edu');
    assert.equal(await read(before), null);
    assert.deepEqual((await read(after)).recruits, [7]);
  });

  await t.test('nothing secret is stored as it is, and other database logins see nothing', async () => {
    const who = await enter('secret@school.edu');
    const everything = JSON.stringify(await sql(`SELECT (SELECT json_agg(c) FROM accounts.coaches c) AS coaches,
      (SELECT json_agg(s) FROM accounts.sessions s) AS sessions, (SELECT json_agg(x) FROM accounts.tries x) AS tries`));
    assert.equal(everything.includes(PASSWORD) || everything.includes(who.cookie.split('=')[1]) || everything.includes('6.6.6.6'), false);
    for (const query of ['SELECT * FROM accounts.coaches', "SELECT accounts.invite('me@x.edu', 'Me', 'Wexmoor University')"]) {
      await assert.rejects(transaction(address, '', async (client) => {
        await client.query('CREATE ROLE accounts_stranger');
        await client.query('SET LOCAL ROLE accounts_stranger');
        await client.query(query);
      }), /permission denied/);
    }
  });

  await t.test('deleting a coach deletes everything of theirs', async () => {
    const who = await enter('gone@school.edu');
    await save(who, { recruits: { 9: true }, plans: { M2028: {} } });
    await sql("DELETE FROM accounts.coaches WHERE email = 'gone@school.edu'");
    assert.equal(await read(who), null);
    const [{ left }] = await sql('SELECT (SELECT count(*) FROM accounts.recruits WHERE coach_id = $1) + (SELECT count(*) FROM accounts.plans WHERE coach_id = $1) AS left', [who.coach.id]);
    assert.equal(Number(left), 0);
  });

  await t.test('a new deployment keeps every account, even when the sample data is replaced', async () => {
    const who = await enter('keep@school.edu');
    await save(who, { recruits: { 9: true } });
    await prepareAccounts(address);
    await sql('DROP SCHEMA touchpad CASCADE');
    assert.deepEqual((await read(who)).recruits, [9]);
  });

  await t.test('says so when the site has no database, or cannot reach it', async () => {
    assert.equal((await send(session, 'GET', undefined, { database: null })).status, 501);
    const answer = await send(session, 'POST', { email: 'a@school.edu', password: PASSWORD }, { database: 'postgresql://nobody:x@localhost:1/none' });
    assert.equal(answer.status, 503);
    assert.match(answer.body.error, /Try again/);
  });
}
