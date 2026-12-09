// Rank every detector whose output is saved in a folder (raw-*.json, from the
// GPU bench or the lab's "Save model output"), on the same labels.
//   npm run compare:vision -- --labels labels.json --raw-dir eval/vision_bench/out [--combine rfdetr-nano+dfine-s-obj365] [--sweep] [--set key=value] [--out report.md]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseAnnotations } from '../src/vision/eval/annotations.js';
import { combineCaches, compareCaches, formatComparison, parseCombo } from './lib/compareVision.js';

const out = (line = '') => process.stderr.write(`${line}\n`);
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

function parseArgs(argv) {
  const options = { combine: [], set: {}, sweep: false };
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (flag === '--sweep') { options.sweep = true; i -= 1; continue; }
    if (value === undefined) throw new Error(`${flag} needs a value`);
    if (flag === '--labels') options.labels = value;
    else if (flag === '--raw-dir') options.rawDir = value;
    else if (flag === '--combine') options.combine.push(parseCombo(value));
    else if (flag === '--out') options.out = value;
    else if (flag === '--set') {
      const [key, v] = value.split('=');
      options.set[key] = Number(v);
    } else throw new Error(`unknown option "${flag}"`);
  }
  if (!options.labels || !options.rawDir) throw new Error('usage: --labels <labels.json> --raw-dir <folder of raw-*.json> [--combine a+b] [--sweep] [--set key=value] [--out file.md]');
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { images, errors, warnings } = parseAnnotations(readJson(options.labels));
  warnings.forEach((w) => out(`! ${w}`));
  if (errors.length) throw new Error(errors.join('\n'));

  const caches = {};
  for (const file of readdirSync(options.rawDir).filter((f) => /^raw-.*\.json$/.test(f)).sort()) {
    caches[basename(file, '.json').slice(4)] = readJson(join(options.rawDir, file));
  }
  for (const combo of options.combine) {
    for (const key of [combo.person, combo.instrument]) if (!caches[key]) throw new Error(`no raw-${key}.json in ${options.rawDir}`);
    caches[`${combo.person}+${combo.instrument}`] = combineCaches(caches[combo.person], caches[combo.instrument]);
  }
  if (Object.keys(caches).length === 0) throw new Error(`no raw-*.json files in ${options.rawDir}`);

  const rows = await compareCaches(images, caches, { config: options.set, sweep: options.sweep });
  const markdown = `# Detector comparison\n\n${images.length} labelled images · ${new Date().toISOString()}\n\n${formatComparison(rows)}`;
  process.stdout.write(markdown);
  if (options.out) writeFileSync(options.out, markdown);
}

main().catch((error) => {
  out(`✗ ${error.message}`);
  process.exitCode = 1;
});
