import { readFileSync } from 'node:fs';
import { buildStore } from '../app/data.js';

const read = (name) => readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8');
export const store = buildStore(JSON.parse(read('core.json')), read('swims.csv'), read('relays.csv'));
