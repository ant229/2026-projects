// Writes data/facts.json: what Claude is told about the data, without any swimmers.

import { readFileSync, writeFileSync } from 'node:fs';
import { factsOf } from '../app/claude.js';
import { buildStore } from '../app/data.js';

const file = (name) => new URL(`../data/${name}`, import.meta.url);
const read = (name) => readFileSync(file(name), 'utf8');
writeFileSync(file('facts.json'), JSON.stringify(factsOf(buildStore(JSON.parse(read('core.json')), read('swims.csv'), read('relays.csv')))));
