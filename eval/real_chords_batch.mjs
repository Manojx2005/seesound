// Chord check over a folder of real recordings with chord sheets (see real_chords.mjs for the scores).
//
//   node eval/real_chords_batch.mjs <songs dir> [--engine <module path>] [--json out.json] [--only id,id]
//
// <songs dir>/<id>/chart.json  { "title": "...", "lines": [["Em", "C"], ...] }
// <songs dir>/<id>/audio.*     any format ffmpeg reads
// Sheets marked as simplified ("簡単コード", "easy") are skipped: they are not the song's real harmony.
// Keep the folder outside git: the songs and sheets belong to their owners.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { decode, loadEngine, pct, scoreRecording } from './real_chords.mjs';

const SIMPLIFIED = /簡単コード|初心者|\beasy\b/i;

export function songsIn(dir) {
  return readdirSync(dir)
    .map((id) => ({ id, path: join(dir, id) }))
    .filter(({ path }) => existsSync(join(path, 'chart.json')))
    .map(({ id, path }) => ({ id, path, ...JSON.parse(readFileSync(join(path, 'chart.json'), 'utf8')), audio: readdirSync(path).find((f) => f.startsWith('audio.')) }))
    .filter((song) => song.audio && !SIMPLIFIED.test(song.title ?? ''));
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { engine: { type: 'string' }, json: { type: 'string' }, only: { type: 'string' } } });
  if (!positionals[0]) throw new Error('usage: node eval/real_chords_batch.mjs <songs dir> [--engine path] [--json out.json]');
  const only = values.only ? new Set(values.only.split(',')) : null;
  const analyseChart = await loadEngine(values.engine);
  const rows = [];
  for (const song of songsIn(positionals[0]).filter((s) => !only || only.has(s.id))) {
    const { chart, seconds, spans, sheet, match } = scoreRecording(analyseChart, decode(join(song.path, song.audio)), song.lines);
    const row = {
      id: song.id, title: song.title, key: chart.key?.label ?? null, spans: spans.length, sheet: sheet.length, shift: match.shift, seconds,
      chordScore: match.chordScore, timeMatched: match.timeMatched, sheetFound: match.sheetFound, rootTime: match.rootTime, rootFound: match.rootFound,
    };
    rows.push(row);
    console.log(`${pct(row.chordScore).padStart(6)}  time ${pct(row.timeMatched).padStart(6)}  found ${pct(row.sheetFound).padStart(6)}  root ${pct(row.rootTime).padStart(6)}  spans ${String(row.spans).padStart(4)}/${row.sheet}  ${row.title}`);
  }
  const summary = {
    songs: rows.length,
    chordScore: mean(rows.map((r) => r.chordScore)), timeMatched: mean(rows.map((r) => r.timeMatched)),
    sheetFound: mean(rows.map((r) => r.sheetFound)), rootTime: mean(rows.map((r) => r.rootTime)),
  };
  console.log(`\nmean over ${summary.songs} songs: chord score ${pct(summary.chordScore)} · time matched ${pct(summary.timeMatched)} · sheet found ${pct(summary.sheetFound)} · root time ${pct(summary.rootTime)}`);
  if (values.json) writeFileSync(values.json, JSON.stringify({ summary, rows }, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
