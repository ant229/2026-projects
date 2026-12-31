// POST /api/read turns { question, previous } into { filters, unread } with Claude.

import { readFile } from 'node:fs/promises';
import { report } from '../server/alerts.js';
import { limitReached } from '../server/limits.js';
import { readWithClaude } from '../server/reader.js';

const MAX_BODY = 6000;
const refuse = (status, error) => Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });

let facts;

export async function POST(request) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return refuse(501, 'Claude is not set up on this site.');
  // Browsers do not let another website send this type here, so other sites cannot spend the key.
  if (!request.headers.get('content-type')?.startsWith('application/json')) return refuse(415, 'Send the question as JSON.');
  const text = await request.text();
  if (text.length > MAX_BODY) return refuse(413, 'That question is too long.');
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return refuse(400, 'The question did not arrive in one piece.');
  }
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > 300) return refuse(400, 'Ask a question of up to 300 characters.');

  // Vercel sets this header itself, so a visitor cannot fake it.
  const limit = await limitReached(request.headers.get('x-real-ip') ?? 'unknown', apiKey);
  if (limit === 'minute') return refuse(429, 'That is a lot of questions in one minute. Wait a moment.');
  if (limit === 'day') {
    await report('Claude has reached its limit of questions for today', 'Until older questions pass out of the last 24 hours, the built-in rules read every question.');
    return refuse(429, 'Claude has read as many questions as it is allowed today. The built-in rules still work.');
  }

  try {
    facts ??= JSON.parse(await readFile(new URL('../data/facts.json', import.meta.url), 'utf8'));
    const answer = await readWithClaude({ question, previous: body.previous, facts, apiKey, signal: request.signal });
    return Response.json(answer, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    // Someone who left or skipped the wait is not a fault.
    if (!request.signal.aborted) await report('Claude could not read a question', error);
    return refuse(502, 'Claude did not answer.');
  }
}
