// Vercel runs this for each deployment. It makes the sample data, checks it, fills the database if
// one is connected, and puts the page in dist/.

import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { databaseAddress } from '../server/database.js';

function run(command, ...args) {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit' });
  if (error || status !== 0) throw new Error(`${command} ${args.join(' ')} failed`, { cause: error });
}

run('npm', 'run', 'data');
// The rehearsed demo questions must still have the answers in the script.
run('node', '--test', 'tests/script.test.js');

if (databaseAddress('load')) {
  try {
    run('npm', 'run', 'load');
  } catch (error) {
    // The site still works on its bundled copy, and /api/status says so.
    console.warn(`WARNING: the database was not filled. ${error.message}. The reason is above.`);
  }
} else console.log('No POSTGRES_URL is set, so the site will use its bundled sample data.');

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
for (const item of ['index.html', 'privacy.html', 'app']) cpSync(item, `dist/${item}`, { recursive: true });
