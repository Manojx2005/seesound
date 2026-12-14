// A readable Markdown report from evaluateSet() output (CLI and lab "Copy report").
import { MISSED, NONE } from './metrics.js';

const pct = (v) => (v === null || v === undefined ? '–' : `${(v * 100).toFixed(1)}%`);
const num = (v, digits = 2) => (v === null || v === undefined ? '–' : v.toFixed(digits));

function confusionTable(confusion) {
  const rows = Object.keys(confusion).sort();
  const cols = [...new Set([...rows, ...Object.values(confusion).flatMap(Object.keys)])]
    .sort((a, b) => (a === MISSED) - (b === MISSED) || (a === NONE) - (b === NONE) || a.localeCompare(b));
  if (rows.length === 0) return ['_No labelled performers._'];
  return [
    `| true ↓ / predicted → | ${cols.join(' | ')} |`,
    `|---|${cols.map(() => '---:').join('|')}|`,
    ...rows.map((r) => `| ${r} | ${cols.map((c) => confusion[r][c] ?? '').join(' | ')} |`),
  ];
}

/** @param {Awaited<ReturnType<import('./runEval.js').evaluateSet>>} run @param {{ modelId?: string, date?: string }} [meta] */
export function formatReport(run, meta = {}) {
  const r = run.report;
  const lines = [
    '# Vision evaluation',
    '',
    `- Mode: **${run.mode}**${run.mode === 'oracle' ? ' (ground-truth boxes: tests assignment and position only)' : ''}`,
    ...(meta.modelId ? [`- Model: \`${meta.modelId}\``] : []),
    ...(meta.date ? [`- Date: ${meta.date}`] : []),
    `- Images: ${r.images}${run.failures.length ? ` (${run.failures.length} failed to load)` : ''}`,
    `- Settings: ${Object.entries(run.config).map(([k, v]) => `${k}=${v}`).join(', ')}, matchIou=${run.matchIou}`,
    '',
    '## Summary',
    '',
    '| Metric | Value |',
    '|---|---:|',
    `| **Performer fully right** (found + right instrument + right position) | **${pct(r.endToEnd.accuracy)}** (${r.endToEnd.correct}/${r.endToEnd.total}) |`,
    `| Person precision | ${pct(r.person.precision)} |`,
    `| Person recall | ${pct(r.person.recall)} |`,
    `| Person F1 | ${pct(r.person.f1)} |`,
    `| Mean box IoU (matched) | ${num(r.person.meanIou)} |`,
    `| Instrument right, for found performers | ${pct(r.performerInstrument.accuracy)} (${r.performerInstrument.correct}/${r.performerInstrument.total}) |`,
    `| Instrument family right (e.g. any guitar for a guitar) | ${pct(r.performerInstrument.familyAccuracy)} (${r.performerInstrument.familyCorrect}/${r.performerInstrument.total}) |`,
    `| Position right | ${pct(r.position.accuracy)} (${r.position.correct}/${r.position.total}) |`,
    ...(r.audience.labelled ? [`| Audience removed (labelled audience) | ${pct(r.audience.removalRate)} (${r.audience.removed}/${r.audience.labelled}) |`] : []),
    ...(run.speed ? [`| Model speed | ${num(run.speed.meanMs, 0)} ms/image mean, ${num(run.speed.p95Ms, 0)} ms p95 (${num(run.speed.fps, 1)} images/s) |`] : []),
    `| Performer count exact | ${pct(r.count.accuracy)} (mean error ${num(r.count.meanAbsError)}) |`,
    '',
    '## Which stage the errors come from',
    '',
    ...(Object.keys(r.errorsByCause).length
      ? ['| Cause | Errors |', '|---|---:|', ...Object.entries(r.errorsByCause).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`)]
      : ['_No errors._']),
    '',
    '## Instrument per performer (confusion)',
    '',
    ...confusionTable(r.performerInstrument.confusion),
    '',
    `## Instrument detection (${r.instrumentDetection.imagesUsed} images with instrument boxes)`,
    '',
    '| Instrument | Precision | Recall | F1 | TP | FP | FN |',
    '|---|---:|---:|---:|---:|---:|---:|',
    ...Object.entries(r.instrumentDetection.perClass).map(([cls, m]) => `| ${cls} | ${pct(m.precision)} | ${pct(m.recall)} | ${pct(m.f1)} | ${m.tp} | ${m.fp} | ${m.fn} |`),
    `| **All** | ${pct(r.instrumentDetection.micro.precision)} | ${pct(r.instrumentDetection.micro.recall)} | ${pct(r.instrumentDetection.micro.f1)} | ${r.instrumentDetection.micro.tp} | ${r.instrumentDetection.micro.fp} | ${r.instrumentDetection.micro.fn} |`,
    '',
    '## Images with errors',
    '',
  ];
  const bad = run.perImage.filter((p) => p.eval.errors.length > 0);
  if (bad.length === 0) lines.push('_None._');
  for (const p of bad) {
    lines.push(`- **${p.file}**: ${p.eval.errors.map((e) => `${e.kind} [${e.cause}]${e.expected ? ` expected ${e.expected}` : ''}${e.got ? ` got ${e.got}` : ''}`).join('; ')}`);
  }
  for (const f of run.failures) lines.push(`- **${f.file}**: could not be processed: ${f.message}`);
  return `${lines.join('\n')}\n`;
}
