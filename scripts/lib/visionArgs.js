// Command-line options for scripts/eval-vision.js (kept apart so they can be tested).
import { isAbsolute, relative, resolve } from 'node:path';

export const USAGE = `Usage: npm run eval:vision -- --labels <labels.json> [options]

  --labels <file>      ground-truth labels (data/vision_testset/README.md)       required
  --images <dir>       folder the labels' "file" paths are relative to
  --mode model|oracle  model: run the detector (default); oracle: use the labels' own
                       boxes, to test assignment and position without the model
  --raw-in <file>      reuse saved model output instead of running the model
  --raw-out <file>     save model output (re-run later with --raw-in, or load in the lab)
  --model <id>         detector model id (default Xenova/owlvit-base-patch32)
  --set key=value      pipeline setting, repeatable (e.g. --set personThreshold=0.2)
  --match-iou <n>      overlap needed to count a box as found (default 0.5)
  --out <dir>          write report.md and report.json here
  --fail-below <n>     exit with code 1 when "performer fully right" is below n (0–1)
`;

const VALUE_FLAGS = new Set(['--labels', '--images', '--mode', '--raw-in', '--raw-out', '--model', '--set', '--match-iou', '--out', '--fail-below']);

function toNumber(flag, text) {
  const value = Number(text);
  if (text === '' || !Number.isFinite(value)) throw new Error(`${flag} needs a number, got "${text}"`);
  return value;
}

/** Parse argv (without node and script). Throws with a readable message on bad input. */
export function parseVisionArgs(argv) {
  const options = { mode: 'model', set: {}, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--help' || flag === '-h') { options.help = true; continue; }
    if (!VALUE_FLAGS.has(flag)) throw new Error(`unknown option "${flag}"`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`${flag} needs a value`);
    i += 1;
    if (flag === '--set') {
      const [key, raw] = value.split('=');
      if (!key || raw === undefined) throw new Error(`--set needs key=value, got "${value}"`);
      options.set = { ...options.set, [key]: toNumber(`--set ${key}`, raw) };
    } else if (flag === '--match-iou' || flag === '--fail-below') {
      options[flag === '--match-iou' ? 'matchIou' : 'failBelow'] = toNumber(flag, value);
    } else {
      options[flag.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    }
  }
  if (options.help) return options;
  if (!options.labels) throw new Error('--labels is required');
  if (!['model', 'oracle'].includes(options.mode)) throw new Error(`--mode must be model or oracle, got "${options.mode}"`);
  if (options.mode === 'model' && !options.images && !options.rawIn) throw new Error('model mode needs --images (or --raw-in with saved output)');
  if (options.mode === 'oracle' && !options.images && !options.rawIn) throw new Error('oracle mode needs --images or --raw-in to know each image size');
  return options;
}

/** The image path for a label's "file", refusing paths that leave the images folder. */
export function resolveImagePath(imagesDir, file) {
  const root = resolve(imagesDir);
  const full = resolve(root, file);
  const rel = relative(root, full);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) throw new Error(`"${file}" is outside the images folder`);
  return full;
}
