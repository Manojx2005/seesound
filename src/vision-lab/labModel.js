// Everything the lab shows, computed from its inputs in one pure function.
// Changing a setting re-runs only this (milliseconds); the model never re-runs.
import { aggregate } from '../vision/eval/metrics.js';
import { findPickedFile } from '../vision/eval/draft.js';
import { scoreImage, speedOf } from '../vision/eval/runEval.js';
import { resolveConfig, runPipeline } from '../vision/pipeline.js';

/**
 * @param {object} input
 * @param {{ path: string, width: number, height: number }[]} input.pictures picked images
 * @param {object[]} input.labels parsed annotation images ([] when none loaded)
 * @param {Record<string, { width: number, height: number, raw: object[] }>} input.rawCache model output by picture path
 * @param {'model'|'oracle'} input.mode
 * @param {object} input.config pipeline settings
 * @param {number} input.matchIou
 */
export function buildLabRun({ pictures, labels, rawCache, mode, config, matchIou }) {
  const settings = resolveConfig(config);
  const paths = pictures.map((p) => p.path);
  const labelByPath = new Map();
  const unmatchedLabels = [];
  for (const label of labels) {
    const path = findPickedFile(label.file, paths);
    if (path) labelByPath.set(path, label);
    else unmatchedLabels.push(label.file);
  }

  const rows = pictures.map((picture) => {
    const label = labelByPath.get(picture.path) ?? null;
    const cached = rawCache[picture.path];
    if (mode === 'oracle') {
      if (!label) return { picture, label, status: 'no-labels', result: null, eval: null };
      const scored = scoreImage(label, { width: picture.width, height: picture.height, raw: null }, { mode, settings, matchIou });
      return { picture, label, status: 'ready', result: scored, eval: scored.eval };
    }
    if (!cached) return { picture, label, status: 'waiting', result: null, eval: null };
    if (label) {
      const scored = scoreImage(label, cached, { mode, settings, matchIou });
      return { picture, label, status: 'ready', result: scored, eval: scored.eval };
    }
    const { stages, sceneFrame } = runPipeline(cached.raw, cached, settings);
    return { picture, label, status: 'ready', result: { file: picture.path, stages, sceneFrame }, eval: null };
  });

  const scored = rows.filter((r) => r.eval);
  return {
    rows,
    unmatchedLabels,
    run: {
      mode,
      config: settings,
      matchIou,
      report: aggregate(scored.map((r) => r.eval)),
      speed: speedOf(scored.map((r) => r.result)),
      perImage: scored.map((r) => r.result),
      failures: [],
    },
  };
}
