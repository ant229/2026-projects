// /api/session: GET says who is signed in and what they saved, POST { email, password } signs in, DELETE signs out.

import { readAccount, signIn, signOut } from '../server/accounts.js';
import { readJson, reply } from '../server/request.js';
import { answering, endSession, keepSession, sessionOf } from '../server/session.js';

export const GET = answering(async (request) => reply({ account: await readAccount(sessionOf(request)) }));

export const POST = answering(async (request) => {
  // Vercel sets this header itself, so a visitor cannot fake it.
  const code = await signIn(await readJson(request, 2000), request.headers.get('x-real-ip') ?? 'unknown');
  return reply({ account: await readAccount(code) }, { headers: keepSession(code) });
});

export const DELETE = answering(async (request) => {
  const session = sessionOf(request);
  if (session) await signOut(session);
  return reply({ account: null }, { headers: endSession() });
});
