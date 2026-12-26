/**
 * Lists text that has no French. With a file, checks what the app really showed:
 *   SAID=/tmp/said.txt npx playwright test && npm run french /tmp/said.txt
 */
import { readFileSync } from 'node:fs';
import { COACHES } from '../src/core/coaches';
import { HOUSE_COACHES } from '../src/core/casino/coaches';
import { FR } from '../src/i18n/fr';
import { translator } from '../src/i18n/translate';
import { strings } from './strings';

const file = process.argv[2];
const NAMES = ['Dot', 'Rémy', 'Sunny', 'Walt', 'Noor', 'Gus', 'Inês', 'Kofi', 'Bea', 'Lars', 'root', 'Ada', 'Milo', 'Rosa', 'Quincy', 'Dana', 'Sam', 'Lee', 'Priya', ...COACHES.flatMap((c) => [c.name, c.name.split(' ')[0]!]), ...HOUSE_COACHES.flatMap((c) => [c.name, c.name.split(' ')[0]!])];
const tr = translator(FR, new Set(NAMES));
const all = file ? [...new Set(readFileSync(file, 'utf8').trim().split('\n').map((x) => JSON.parse(x) as string))] : [...strings().keys()];
const show = process.argv.includes('--all');
for (const s of all) {
  const t = tr(s);
  if (show) console.log(`${s}\t${t}`);
}
const by = new Map<string, string>();
for (const m of tr.missed) {
  const [part, whole] = m.split('  <  ') as [string, string];
  if (!by.has(part)) by.set(part, whole);
}
if (!show) for (const [part, whole] of by) console.log(part === whole ? part : `${part}   (in: ${whole})`);
