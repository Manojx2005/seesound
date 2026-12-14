// Measure how well the vision pipeline finds performers and their instruments
// on labelled still images. Options: npm run eval:vision -- --help
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RawImage, pipeline } from '@huggingface/transformers';
import { DEFAULT_MODEL_ID, createDetector } from '../src/vision/detector.js';
import { parseAnnotations } from '../src/vision/eval/annotations.js';
import { formatReport } from '../src/vision/eval/report.js';
import { evaluateSet, makeRawCache, readRawCache } from '../src/vision/eval/runEval.js';
import { USAGE, parseVisionArgs, resolveImagePath } from './lib/visionArgs.js';

const out = (line = '') => process.stderr.write(`${line}\n`);
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

async function main() {
  const options = parseVisionArgs(process.argv.slice(2));
  if (options.help) { process.stdout.write(USAGE); return; }

  const { images, errors, warnings } = parseAnnotations(readJson(options.labels));
  warnings.forEach((w) => out(`! ${w}`));
  if (errors.length) { errors.forEach((e) => out(`✗ ${e}`)); throw new Error(`${errors.length} problem(s) in ${options.labels}`); }

  const cache = options.rawIn ? readRawCache(readJson(options.rawIn)) : null;
  const modelId = cache?.modelId ?? options.model ?? DEFAULT_MODEL_ID;
  const fresh = [];
  let detector = null;
  const loadImage = (image) => RawImage.read(resolveImagePath(options.images, image.file));

  const getRaw = async (image) => {
    const cached = cache?.images[image.file];
    if (cached) return cached;
    if (!options.images) throw new Error('not in --raw-in cache and no --images folder given');
    if (!detector) {
      out(`Loading ${modelId}… (downloaded once, then cached)`);
      detector = await createDetector({ pipeline, modelId });
    }
    const pixels = await loadImage(image);
    const start = performance.now();
    const raw = await detector.detect(pixels);
    const entry = { width: pixels.width, height: pixels.height, raw, ms: Math.round(performance.now() - start) };
    fresh.push([image.file, entry]);
    return entry;
  };
  const getSize = async (image) => {
    const cached = cache?.images[image.file];
    if (cached) return { width: cached.width, height: cached.height };
    const pixels = await loadImage(image);
    return { width: pixels.width, height: pixels.height };
  };

  const run = await evaluateSet({
    images, mode: options.mode, getRaw, getSize, config: options.set, matchIou: options.matchIou,
    onImage: (done, total, file) => out(`[${done}/${total}] ${file}`),
  });

  if (options.rawOut) {
    const merged = [...Object.entries(cache?.images ?? {}), ...fresh];
    writeFileSync(options.rawOut, JSON.stringify(makeRawCache(modelId, merged)));
    out(`Saved model output for ${merged.length} image(s) to ${options.rawOut}`);
  }
  const markdown = formatReport(run, { modelId: options.mode === 'model' ? modelId : undefined, date: new Date().toISOString() });
  process.stdout.write(markdown);
  if (options.out) {
    mkdirSync(options.out, { recursive: true });
    writeFileSync(join(options.out, 'report.md'), markdown);
    const { perImage, ...summary } = run;
    writeFileSync(join(options.out, 'report.json'), JSON.stringify({ ...summary, modelId, images: perImage.map((p) => ({ file: p.file, sceneFrame: p.sceneFrame, eval: p.eval })) }, null, 2));
    out(`Wrote ${join(options.out, 'report.md')} and report.json`);
  }
  const score = run.report.endToEnd.accuracy ?? 0;
  if (options.failBelow !== undefined && score < options.failBelow) {
    out(`✗ performer fully right ${(score * 100).toFixed(1)}% is below ${(options.failBelow * 100).toFixed(1)}%`);
    process.exitCode = 1;
  }
  if (run.failures.length) process.exitCode = 1;
}

main().catch((error) => {
  out(`✗ ${error.message}`);
  if (error.message.includes('required') || error.message.includes('option')) out(`\n${USAGE}`);
  process.exitCode = 1;
});
