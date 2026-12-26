// GET /api/status says whether the database and the Claude key are connected. It never shows either.

import { sampleFiles } from '../server/sample_files.js';

export async function GET() {
  const { source, problem } = await sampleFiles();
  return Response.json({
    data: source === 'database' ? 'Read from the database' : problem ?? 'No database is connected, so the bundled sample data is used',
    // Checking that the key works would cost money on every visit.
    claude: process.env.ANTHROPIC_API_KEY ? 'A key is set' : 'No key is set, so only the built-in rules read questions',
  }, { headers: { 'cache-control': 'no-store' } });
}
