// Score many detectors' saved output on the same labels, and rank them.
// Used by scripts/compare-vision.js. Pure: files are read by the caller.
import { PERSON } from '../../src/vision/classes.js';
import { evaluateSet, readRawCache } from '../../src/vision/eval/runEval.js';

/** A short model name for tables: the cache's modelId, or the file's key. */
export const cacheName = (cache, fallback) => cache.name ?? cache.modelId ?? fallback;

/**
 * People from one model, instruments from another (e.g. a fast person
 * detector + an instrument detector). Time is the sum: both would run.
 */
export function combineCaches(personCache, instrumentCache) {
  const images = {};
  for (const [file, p] of Object.entries(personCache.images)) {
    const i = instrumentCache.images[file];
    if (!i) continue;
    if (p.width !== i.width || p.height !== i.height) throw new Error(`"${file}" has different sizes in the two caches`);
    images[file] = {
      width: p.width,
      height: p.height,
      raw: [...p.raw.filter((d) => d.label === PERSON), ...i.raw.filter((d) => d.label !== PERSON)],
      ...(Number.isFinite(p.ms) && Number.isFinite(i.ms) ? { ms: p.ms + i.ms } : {}),
    };
  }
  return { version: personCache.version, name: `${cacheName(personCache)} + ${cacheName(instrumentCache)}`, modelId: `${personCache.modelId}+${instrumentCache.modelId}`, images };
}

/** Parse "--combine a+b" into the two cache keys. */
export function parseCombo(text) {
  const parts = text.split('+').map((s) => s.trim());
  if (parts.length !== 2 || parts.some((p) => !p)) throw new Error(`--combine needs personModel+instrumentModel, got "${text}"`);
  return { person: parts[0], instrument: parts[1] };
}

/**
 * Score thresholds to try per model. Models score on very different scales
 * (OWL-ViT ~0.1–0.4, DETR-style ~0.3–0.9), so one setting is unfair to some.
 */
export const SWEEP = Object.freeze({
  personThreshold: Object.freeze([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]),
  instrumentThreshold: Object.freeze([0.05, 0.1, 0.2, 0.3, 0.4, 0.5]),
});

const endToEnd = (run) => run.report.endToEnd.accuracy ?? -1;
const personF1 = (run) => run.report.person.f1 ?? -1;
/** Better = more performers fully right; ties go to better person F1. */
const isBetter = (a, b) => endToEnd(a) > endToEnd(b) || (endToEnd(a) === endToEnd(b) && personF1(a) > personF1(b));

async function bestThresholds(images, getRaw, options) {
  let best = null;
  for (const personThreshold of SWEEP.personThreshold) {
    for (const instrumentThreshold of SWEEP.instrumentThreshold) {
      const config = { ...options.config, personThreshold, instrumentThreshold };
      const run = await evaluateSet({ images, mode: 'model', getRaw, ...options, config });
      if (!best || isBetter(run, best)) best = run;
    }
  }
  return best;
}

/**
 * Evaluate each cache on the labels.
 * @param {object[]} images parsed labels
 * @param {Record<string, object>} caches key → raw cache (validated here)
 * @param {{ config?: object, matchIou?: number, sweep?: boolean }} [options]
 *   sweep: also find each model's best score thresholds (row.tuned). Tuned on
 *   the same images it is scored on, so it is optimistic: use it to compare
 *   models fairly, not as the expected accuracy.
 */
export async function compareCaches(images, caches, { sweep = false, ...options } = {}) {
  const rows = [];
  for (const [key, raw] of Object.entries(caches)) {
    const cache = readRawCache(raw);
    const getRaw = async (image) => {
      const entry = cache.images[image.file];
      if (!entry) throw new Error('no output for this image');
      return entry;
    };
    const run = await evaluateSet({ images, mode: 'model', getRaw, ...options });
    const tuned = sweep ? await bestThresholds(images, getRaw, options) : null;
    rows.push({ key, name: cacheName(cache, key), run, tuned });
  }
  const rank = (row) => row.tuned ?? row.run;
  return rows.sort((a, b) => endToEnd(rank(b)) - endToEnd(rank(a)) || (a.run.speed?.meanMs ?? Infinity) - (b.run.speed?.meanMs ?? Infinity));
}

const pct = (v) => (v === null || v === undefined ? '–' : `${(v * 100).toFixed(0)}%`);

/** One Markdown table, best first. With a sweep, the metrics are at each model's best thresholds. */
export function formatComparison(rows) {
  const isTuned = rows.some((row) => row.tuned);
  const head = [
    `| # | Model | Fully right${isTuned ? ' (best) | at default | best thresholds (person / instrument)' : ''} | Person P | Person R | Instrument | Family | Position | Audience removed | ms/image | images/s | Missing |`,
    `|---:|---|---:|${isTuned ? '---:|---|' : ''}---:|---:|---:|---:|---:|---:|---:|---:|---:|`,
  ];
  const body = rows.map(({ name, run, tuned }, i) => {
    const shown = tuned ?? run;
    const r = shown.report;
    const s = run.speed;
    const tunedCells = isTuned ? ` ${pct(run.report.endToEnd.accuracy)} | ${tuned ? `${tuned.config.personThreshold} / ${tuned.config.instrumentThreshold}` : '–'} |` : '';
    return `| ${i + 1} | ${name} | **${pct(r.endToEnd.accuracy)}** |${tunedCells} ${pct(r.person.precision)} | ${pct(r.person.recall)} | ${pct(r.performerInstrument.accuracy)} | ${pct(r.performerInstrument.familyAccuracy)} | ${pct(r.position.accuracy)} | ${r.audience.labelled ? pct(r.audience.removalRate) : '–'} | ${s ? Math.round(s.meanMs) : '–'} | ${s ? s.fps.toFixed(1) : '–'} | ${run.failures.length || ''} |`;
  });
  const notes = [
    '_Fully right = found + right instrument + right position. Family = right instrument group (any guitar for a guitar). Missing = labelled images the model has no output for._',
    ...(isTuned ? ['_Best thresholds are tuned on these same images, so "best" is optimistic: use it to compare models fairly, not as expected accuracy._'] : []),
  ];
  return [...head, ...body, '', ...notes, ''].join('\n');
}
