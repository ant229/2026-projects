// What every address that takes JSON has in common.

/** A request that cannot be carried out, with a reason the visitor can be shown as it is. */
export class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const reply = (body, { status = 200, headers = {} } = {}) => Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });

export async function readJson(request, limit) {
  // Browsers do not let another website send this type here, so other sites cannot act for a signed-in coach.
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new Refusal(415, 'Send this as JSON.');
  const text = await request.text();
  if (text.length > limit) throw new Refusal(413, 'That is too much to save at once.');
  try {
    const body = JSON.parse(text);
    if (body !== null && typeof body === 'object') return body;
  } catch { /* refused below, like anything else that is not an object */ }
  throw new Refusal(400, 'The request did not arrive in one piece.');
}
