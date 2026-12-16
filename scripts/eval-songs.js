// Score the live chord detector on real chord charts (ChoCo excerpts rendered by src/sound/eval/songRender.js)
// under clean, room, crowd and phone conditions.
//   node scripts/eval-songs.js [--set dev|test] [--limit 60] [--out folder]
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CHEAP_PHONE, crowd, phone, reverb } from '../src/sound/eval/degrade.js';
import { CLEAN, runHarmonyEval } from '../src/sound/eval/runHarmony.js';
import { renderSong } from '../src/sound/eval/songRender.js';
import { readSongBench } from './lib/songBench.js';

export const SONG_CONDITIONS = Object.freeze([
  CLEAN,
  { id: 'reverb-0.8', label: 'Room (RT60 0.8 s)', apply: (samples, rate) => reverb(samples, rate, .8) },
  { id: 'crowd-10', label: 'Crowd 10 dB SNR', apply: (samples, rate) => crowd(samples, rate, 10) },
  { id: 'phone', label: 'Phone mic', apply: phone },
  CHEAP_PHONE,
]);

const METRICS = ['majmin', 'sevenths', 'shown', 'shownAccuracy', 'bass'];
const NAMES = { majmin: 'Maj/min', sevenths: 'Sevenths', shown: 'Coverage', shownAccuracy: 'Accuracy when shown', bass: 'Bass' };

export function songMarkdown(report, set, arrangements) {
  const rows = report.results.map(({ label, metrics }) =>
    `| ${label} | ${METRICS.map((m) => metrics[m] == null ? '–' : metrics[m].toFixed(3)).join(' | ')} |`);
  const styles = Object.entries(arrangements.reduce((counts, { comping }) => ({ ...counts, [comping]: (counts[comping] ?? 0) + 1 }), {}))
    .map(([style, count]) => `${style} ${count}`).join(', ');
  return [
    `# SeeSound real-song chord evaluation · ${report.date}`, '',
    `${report.corpus}. ${arrangements.length} excerpts of 40 s (${set} set); comping: ${styles}.`, '',
    `| Condition | ${METRICS.map((m) => NAMES[m]).join(' | ')} |`, `|---|${METRICS.map(() => '---:').join('|')}|`, ...rows, '',
    'Scores are duration-weighted over 100 ms decisions, as in harmony.md (mir_eval-style maj/min and sevenths).',
    'Charts are expert annotations from ChoCo (Isophonics, USpop2002, RWC-Pop, Robbie Williams; CC BY 4.0),',
    'rendered with a seeded synthetic band, so this measures the detector on real progressions and timings, not on real recordings.', '',
  ].join('\n');
}

async function main() {
  const { values } = parseArgs({ options: { set: { type: 'string', default: 'dev' }, limit: { type: 'string' }, out: { type: 'string' } } });
  if (!['dev', 'test'].includes(values.set)) throw new Error('--set must be dev or test');
  const bench = await readSongBench('data/progressions/raw', { limit: values.limit ? Number(values.limit) : Infinity });
  const songs = bench[values.set];
  const rendered = songs.map((song) => renderSong(song));
  const report = runHarmonyEval({
    clips: rendered.map(({ id, blocks, samples }) => ({ id, blocks, samples })), conditions: SONG_CONDITIONS,
    corpus: 'ChoCo chord charts',
  });
  const output = resolve(values.out ?? 'eval/sound/' + report.date);
  await mkdir(output, { recursive: true });
  const slim = { ...report, results: report.results.map(({ details, ...rest }) => rest) };
  await Promise.all([
    writeFile(resolve(output, `songs-${values.set}.md`), songMarkdown(report, values.set, rendered.map((r) => r.arrangement))),
    writeFile(resolve(output, `songs-${values.set}.json`), JSON.stringify(slim, null, 2) + '\n'),
  ]);
  for (const { label, metrics } of report.results) console.log(label.padEnd(20), METRICS.map((m) => `${m} ${metrics[m]?.toFixed(3)}`).join('  '));
}

if (import.meta.url === new URL(process.argv[1], 'file:').href || process.argv[1]?.endsWith('eval-songs.js')) {
  main().catch((error) => {
    console.error('Song evaluation failed: ' + error.message);
    process.exitCode = 1;
  });
}
