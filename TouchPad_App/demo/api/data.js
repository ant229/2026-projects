// GET /data/core.json, /data/swims.csv and /data/relays.csv arrive here (see vercel.json).

import { gzipSync } from 'node:zlib';
import { report } from '../server/alerts.js';
import { FILES, sampleFiles } from '../server/sample_files.js';

export async function GET(request) {
  const name = FILES.find((file) => request.url.includes(file));
  if (!name) return Response.json({ error: 'There is no such data file.' }, { status: 404 });
  let answer;
  try {
    answer = await sampleFiles();
  } catch (error) {
    await report('The swim data could not be sent, so the site is down', error);
    return Response.json({ error: 'The swim data could not be read.' }, { status: 500, headers: { 'cache-control': 'no-store' } });
  }
  const { files, source } = answer;
  // Compressed here because Vercel refuses answers over 4.5 MB, which the swims are close to.
  return new Response(gzipSync(files[name]), {
    headers: {
      'content-type': name.endsWith('.json') ? 'application/json' : 'text/csv; charset=utf-8',
      'content-encoding': 'gzip',
      // Short, so an edit in the database shows within a couple of minutes.
      'cache-control': 'public, max-age=0, s-maxage=60',
      'x-touchpad-source': source,
    },
  });
}
