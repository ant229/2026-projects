// GET /api/status says whether the database, coach accounts, the Claude key and the alert emails are set up. It never shows a key or an address.

import { alertsReady } from '../server/alerts.js';
import { databaseAddress } from '../server/database.js';
import { sampleFiles } from '../server/sample_files.js';

export async function GET() {
  const { source, problem } = await sampleFiles();
  return Response.json({
    data: source === 'database' ? 'Read from the database' : problem ?? 'No database is connected, so the bundled sample data is used',
    // Checking that the key works would cost money on every visit.
    claude: process.env.ANTHROPIC_API_KEY ? 'A key is set' : 'No key is set, so only the built-in rules read questions',
    accounts: databaseAddress() ? 'Coaches can sign in once invited' : 'No database is connected, so there is no sign-in',
    alerts: alertsReady() ? 'Problems are emailed' : 'No alert email is set, so problems are only logged',
  }, { headers: { 'cache-control': 'no-store' } });
}
