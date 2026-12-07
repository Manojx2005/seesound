// Writes data/taxonomy.json from src/genre/taxonomy.js so Python evaluation
// code uses exactly the same genre → family mapping as the app.
// Run: npm run export:taxonomy
import { mkdirSync, writeFileSync } from 'node:fs';
import { FAMILIES, MUSIC_LABEL } from '../src/genre/taxonomy.js';

const OUT = new URL('../data/taxonomy.json', import.meta.url);

mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
writeFileSync(OUT, `${JSON.stringify({
  model: 'MIT/ast-finetuned-audioset-10-10-0.4593',
  musicLabel: MUSIC_LABEL,
  families: FAMILIES,
}, null, 2)}\n`);
process.stdout.write(`Wrote ${FAMILIES.length} families to data/taxonomy.json\n`);
