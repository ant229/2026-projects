// POST /api/join { code } says who an invitation is for. With a password too, it sets that and signs the coach in.
// The code travels in the body, because addresses are kept in logs.

import { acceptInvitation, readAccount, readInvitation } from '../server/accounts.js';
import { readJson, reply } from '../server/request.js';
import { answering, keepSession } from '../server/session.js';

export const POST = answering(async (request) => {
  const body = await readJson(request, 2000);
  if (body.password === undefined) return reply({ invited: await readInvitation(body.code) });
  const session = await acceptInvitation(body);
  return reply({ account: await readAccount(session) }, { headers: keepSession(session) });
});
