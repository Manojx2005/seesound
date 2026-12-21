// Chord check on a real recording when the reference chart has no timings (a chord sheet: chords in order, line by
// line). The app's file-mode chart (analyseChart, as the Learn tab runs it) is aligned to the sheet like two texts
// (Needleman–Wunsch), trying all 12 transpositions in case the sheet is written in another key or for a capo.
//
//   node eval/real_chords.mjs <audio file> <chart.json> [--json out.json] [--engine <module path>]
//
// chart.json: { "lines": [["Em", "C", "B"], ...] } — symbols like Em7, F#dim, D/F#, N.C. (no-chord marks are skipped).
// Keep songs and sheets you don't own the rights to on your own machine or the shared drive, never in git.
//
// Scores:
//   time matched    share of the time a chord was shown that it equals the sheet chord it aligns with
//   sheet found     share of sheet chords that the app showed (aligned to an identical chord)
//   root matched    the same two scores counting only the root (C for C, Cm and C7), a looser view
//   chord score     harmonic mean of time matched and sheet found: the headline number. Either alone can be gamed
//                   (few long chords push time matched up; many short ones push sheet found up), the mean cannot.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const FILE_RATE = 22050; // useChordChart decodes at this rate
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SHORT = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const ALIAS = { Db: 'C#', 'D#': 'Eb', Gb: 'F#', 'G#': 'Ab', 'A#': 'Bb', Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C' };
const SCORE = Object.freeze({ same: 2, sameRoot: 0.5, other: -1, gap: -0.7 });

/**
 * A sheet symbol as the triad the app can show: { root, quality: 'major' | 'minor', kind?: 'dim' }, or null for
 * no chord and chords it has no triad for (sus, power chords). Sevenths count as their triad; a slash bass is ignored.
 */
export function sheetTriad(symbol) {
  const m = /^([A-G](?:#|b|♯|♭)?)([^/]*)/.exec(String(symbol).trim());
  if (!m) return null;
  const letter = m[1].replace('♯', '#').replace('♭', 'b');
  const root = NAMES.indexOf(ALIAS[letter] ?? letter);
  const rest = m[2];
  if (root < 0 || /^(sus|5$)/.test(rest)) return null;
  if (/^(dim|o|m7-5|m7b5)/.test(rest)) return { root, quality: 'minor', kind: 'dim' };
  const isMinor = /^m(?!aj)/.test(rest) || /^min/.test(rest);
  return { root, quality: isMinor ? 'minor' : 'major' };
}

export const triadName = (c) => (c ? `${SHORT[c.root]}${c.kind === 'dim' ? 'dim' : c.quality === 'minor' ? 'm' : ''}` : '—');
const sameTriad = (a, b) => a.root === b.root && a.quality === b.quality && (a.kind === 'dim') === (b.kind === 'dim');
const transpose = (c, shift) => ({ ...c, root: (c.root + shift + 12) % 12 });

/** Merge neighbours that show the same triad into one span with its total duration. */
export function detectedSpans(segments) {
  const spans = [];
  for (const seg of segments) {
    const chord = { root: seg.root, quality: seg.quality, ...(seg.kind === 'dim' ? { kind: 'dim' } : {}) };
    const last = spans.at(-1);
    const seconds = seg.end - seg.start;
    if (last && sameTriad(last.chord, chord)) spans[spans.length - 1] = { ...last, seconds: last.seconds + seconds };
    else spans.push({ chord, seconds, start: seg.start });
  }
  return spans;
}

/** Global alignment of detected spans to sheet chords. Returns pairs [spanIndex | null, sheetIndex | null]. */
export function align(spans, sheet) {
  const n = spans.length;
  const m = sheet.length;
  const pairScore = (a, b) => (sameTriad(a, b) ? SCORE.same : a.root === b.root ? SCORE.sameRoot : SCORE.other);
  const H = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 1; i <= n; i += 1) H[i][0] = i * SCORE.gap;
  for (let j = 1; j <= m; j += 1) H[0][j] = j * SCORE.gap;
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      H[i][j] = Math.max(H[i - 1][j - 1] + pairScore(spans[i - 1].chord, sheet[j - 1]), H[i - 1][j] + SCORE.gap, H[i][j - 1] + SCORE.gap);
    }
  }
  const pairs = [];
  let i = n;
  let j = m;
  // Scores are sums of decimals, so the trace-back compares with a tolerance (exact === drifted and never matched).
  const near = (x, y) => Math.abs(x - y) < 1e-6;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && near(H[i][j], H[i - 1][j - 1] + pairScore(spans[i - 1].chord, sheet[j - 1]))) { pairs.push([i - 1, j - 1]); i -= 1; j -= 1; }
    else if (i > 0 && (j === 0 || near(H[i][j], H[i - 1][j] + SCORE.gap))) { pairs.push([i - 1, null]); i -= 1; }
    else { pairs.push([null, j - 1]); j -= 1; }
  }
  return { pairs: pairs.reverse(), score: H[n][m] };
}

export const harmonicMean = (a, b) => (a + b > 0 ? (2 * a * b) / (a + b) : 0);

/** The scores for one alignment (see the header). */
export function alignmentScores(spans, sheet, pairs) {
  const total = spans.reduce((sum, s) => sum + s.seconds, 0) || 1;
  let timeSame = 0;
  let timeRoot = 0;
  let foundSame = 0;
  let foundRoot = 0;
  for (const [si, ri] of pairs) {
    if (si === null || ri === null) continue;
    const a = spans[si].chord;
    const b = sheet[ri];
    if (a.root === b.root) { timeRoot += spans[si].seconds; foundRoot += 1; }
    if (sameTriad(a, b)) { timeSame += spans[si].seconds; foundSame += 1; }
  }
  const timeMatched = timeSame / total;
  const sheetFound = foundSame / (sheet.length || 1);
  return {
    timeMatched, sheetFound, chordScore: harmonicMean(timeMatched, sheetFound),
    rootTime: timeRoot / total, rootFound: foundRoot / (sheet.length || 1),
  };
}

/** Best transposition of the sheet (0–11 semitones up) for these spans, with its alignment and scores. */
export function bestMatch(spans, sheet) {
  let best = null;
  for (let shift = 0; shift < 12; shift += 1) {
    const moved = sheet.map((c) => transpose(c, shift));
    const { pairs, score } = align(spans, moved);
    if (!best || score > best.score) best = { shift, score, pairs, sheet: moved };
  }
  return { ...best, ...alignmentScores(spans, best.sheet, best.pairs) };
}

export function decode(path, rate = FILE_RATE) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4).slice();
}

export const loadEngine = async (path = 'src/learn/chart.js') => (await import(pathToFileURL(resolve(path)).href)).analyseChart;

/** Run the app's file-mode chart on one recording and score it against a chord sheet's lines. */
export function scoreRecording(analyseChart, samples, lines, rate = FILE_RATE) {
  const sheet = lines.flat().map(sheetTriad).filter(Boolean);
  const started = performance.now();
  const chart = analyseChart(samples, rate);
  const seconds = (performance.now() - started) / 1000;
  const spans = detectedSpans(chart.segments);
  return { chart, seconds, spans, sheet, match: bestMatch(spans, sheet) };
}

export const pct = (x) => `${(100 * x).toFixed(1)}%`;

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { json: { type: 'string' }, engine: { type: 'string' } } });
  const [audioPath, chartPath] = positionals;
  if (!audioPath || !chartPath) throw new Error('usage: node eval/real_chords.mjs <audio> <chart.json> [--json out.json]');
  const analyseChart = await loadEngine(values.engine);
  const lines = JSON.parse(readFileSync(chartPath, 'utf8')).lines;
  const { chart, seconds, spans, sheet, match } = scoreRecording(analyseChart, decode(audioPath), lines);
  const shown = spans.reduce((sum, s) => sum + s.seconds, 0);
  console.log(`analysis ${seconds.toFixed(1)} s · key ${chart.key?.label ?? '—'} · ${spans.length} chord spans over ${shown.toFixed(0)} s · sheet ${sheet.length} chords`);
  console.log(`best fit: sheet moved ${match.shift} semitone(s) up`);
  console.log(`chord score ${pct(match.chordScore)} (time matched ${pct(match.timeMatched)} · sheet found ${pct(match.sheetFound)}) · root: time ${pct(match.rootTime)}, found ${pct(match.rootFound)}`);
  console.log('first 24 aligned (app → sheet):');
  console.log(match.pairs.slice(0, 24).map(([si, ri]) => `${si === null ? '·' : triadName(spans[si].chord)}→${ri === null ? '·' : triadName(match.sheet[ri])}`).join('  '));
  if (values.json) {
    writeFileSync(values.json, JSON.stringify({
      audio: audioPath, key: chart.key?.label ?? null, spans: spans.length, sheet: sheet.length, shift: match.shift,
      chordScore: match.chordScore, timeMatched: match.timeMatched, sheetFound: match.sheetFound, rootTime: match.rootTime, rootFound: match.rootFound,
    }, null, 2));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
