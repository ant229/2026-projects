// Runs the built site on this computer the way Vercel does. For trying things out, not for hosting.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, normalize } from 'node:path';
import { Readable } from 'node:stream';
import * as data from '../api/data.js';
import * as join from '../api/join.js';
import * as problem from '../api/problem.js';
import * as read from '../api/read.js';
import * as saved from '../api/saved.js';
import * as session from '../api/session.js';
import * as status from '../api/status.js';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const ROUTES = {
  '/api/join': join, '/api/problem': problem, '/api/read': read, '/api/saved': saved, '/api/session': session, '/api/status': status,
};
const { headers: [{ headers: SECURITY }] } = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url)));

async function answer(request) {
  const { pathname } = new URL(request.url);
  const route = pathname.startsWith('/data/') ? data : ROUTES[pathname];
  if (route) return route[request.method]?.(request) ?? new Response('Method not allowed', { status: 405 });
  const file = pathname === '/' ? '/index.html' : normalize(pathname);
  try {
    return new Response(await readFile(new URL(`../dist${file}`, import.meta.url)), { headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

export const server = createServer(async (incoming, outgoing) => {
  const { method, url, headers } = incoming;
  const body = method === 'GET' || method === 'HEAD' ? undefined : Readable.toWeb(incoming);
  const response = await answer(new Request(new URL(url, 'http://localhost'), { method, headers, body, duplex: 'half' }));
  outgoing.writeHead(response.status, { ...Object.fromEntries(SECURITY.map((h) => [h.key, h.value])), ...Object.fromEntries(response.headers) });
  outgoing.end(Buffer.from(await response.arrayBuffer()));
});

if (import.meta.filename === process.argv[1]) {
  const port = process.env.PORT ?? 8123;
  server.listen(port, '127.0.0.1', () => console.log(`Open http://localhost:${port}`));
}
