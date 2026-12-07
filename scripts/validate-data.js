// Checks the data folder's CSV files against data/taxonomy.json.
// Run: npm run validate:data   (exit code 1 if anything must be fixed)
import { existsSync, readFileSync } from 'node:fs';
import { checkConcertSources, checkGenreMap, checkManifest, parseCsv } from './lib/dataChecks.js';

const root = new URL('../data/', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const taxonomy = JSON.parse(read('taxonomy.json'));

const FILES = [
  { path: 'genre_testset/manifest.csv', check: (rows) => checkManifest(rows, taxonomy), required: true },
  { path: 'genre_map.csv', check: (rows) => checkGenreMap(rows, taxonomy), required: false },
  { path: 'concert_sources.csv', check: (rows) => checkConcertSources(rows), required: false },
];

const out = (line = '') => process.stdout.write(`${line}\n`);
let errorCount = 0;

for (const { path, check, required } of FILES) {
  out(`\n■ data/${path}`);
  if (!existsSync(new URL(path, root))) {
    if (required) { errorCount += 1; out('  ✗ file is missing'); } else out('  – not created yet (skipped)');
    continue;
  }
  const { errors, warnings, stats } = check(parseCsv(read(path)));
  errors.forEach((e) => out(`  ✗ ${e}`));
  warnings.forEach((w) => out(`  ! ${w}`));
  if (stats) out(`  ${JSON.stringify(stats)}`);
  if (errors.length === 0) out('  ✓ no errors');
  errorCount += errors.length;
}

out(errorCount === 0 ? '\nAll checks passed (fix "!" warnings when you can).' : `\n${errorCount} error(s) to fix.`);
process.exitCode = errorCount === 0 ? 0 : 1;
