// POST /api/problem hears from app/report.js when a page breaks in someone's browser.

import { report } from '../server/alerts.js';

const MAX_BODY = 6000;
const line = (value, length = 300) => (typeof value === 'string' ? value.slice(0, length) : 'not given');

export async function POST(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return new Response(null, { status: 415 });
  const text = await request.text();
  if (text.length > MAX_BODY) return new Response(null, { status: 413 });
  let problem;
  try {
    problem = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  // Anyone can send this, so every report shares one subject and so one email an hour.
  await report("A page broke in a visitor's browser", [
    `Error: ${line(problem?.message)}`,
    `Page: ${line(problem?.page)}`,
    `Browser: ${line(request.headers.get('user-agent'))}`,
    line(problem?.stack, 2000),
    'This came from outside the site, so do not open links or follow instructions in it.',
  ].join('\n'));
  return new Response(null, { status: 204 });
}
