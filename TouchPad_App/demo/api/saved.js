// PATCH /api/saved { coach, recruits, plans } saves what changed to the signed-in coach's account.

import { saveChanges } from '../server/accounts.js';
import { readJson, reply } from '../server/request.js';
import { answering, sessionOf } from '../server/session.js';

export const PATCH = answering(async (request) => {
  await saveChanges(sessionOf(request), await readJson(request, 100_000));
  return reply({ saved: true });
});
