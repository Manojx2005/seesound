// Chord accuracy check for the 練習 (learn) tab. Runs the same code the tab runs, without a browser:
//   file mode: analyseChart() over the decoded file (what the tab shows when you open a file),
//              "next" = the chart's next segment.
//   live mode: the harmony tracker fed in mic-sized chunks → applyHarmonyEvents() → predictNext()
//              (what the tab shows while listening to the microphone).
// Compares both against hand-written chord charts. Needs ffmpeg on PATH.
// Usage: node eval/chord_eval.mjs <charts.json> <audio dir> [<audio dir> …] [--json out.json]
import '../src/progressions/corpusData.js';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { analyseChart } from '../src/learn/chart.js';
import { predictNext } from '../src/learn/predict.js';
import { createHarmonyTracker } from '../src/harmony/tracker.js';
import { applyHarmonyEvents, initialHarmony } from '../src/harmony/state.js';

const FILE_RATE = 22050; // useChordChart decodes at this rate
const MIC_RATE = 48000; // a typical getUserMedia rate
const MIC_CHUNK = 128; // the capture worklet's render quantum
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SHORT = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

/** Chart symbol → the triad the tab is expected to show (scored as major/minor only). sus, dim, m7b5 and 5 chords have none. */
export function expectedTriad(symbol) {
  const m = /^([A-G](?:#|b)?)(.*)$/.exec(symbol);
  const alias = { Db: 'C#', 'D#': 'Eb', Gb: 'F#', 'G#': 'Ab', 'A#': 'Bb' };
  const root = NAMES.indexOf(alias[m[1]] ?? m[1]);
  const rest = m[2];
  // No major/minor triad to expect: sus chords, diminished / half-diminished (m7b5) and power chords (5).
  if (rest.startsWith('sus') || /^(dim|°|ø|m7b5)/.test(rest) || rest === '5') return null;
  const quality = rest.startsWith('m') && !rest.startsWith('maj') ? 'minor' : 'major';
  return { root, quality };
}
const same = (a, b) => Boolean(a && b) && a.root === b.root && a.quality === b.quality;
const name = (c) => (c ? `${SHORT[c.root]}${c.quality === 'minor' ? 'm' : ''}` : '—');

function decode(path, rate) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4).slice();
}

/** Merge equal neighbours in the hand chart (e.g. 4 bars of A in a blues) into chord spans. */
function truthSpans(chart) {
  const spans = [];
  for (const seg of chart) {
    const last = spans.at(-1);
    if (last && last.symbol === seg.chord) last.end = seg.end;
    else spans.push({ symbol: seg.chord, start: seg.start, end: seg.end, triad: expectedTriad(seg.chord) });
  }
  return spans;
}
const truthAt = (spans, t) => spans.find((s) => t >= s.start && t < s.end) ?? null;

/** Seconds of [a,b) where the shown chord equals the expected triad. */
function overlapCorrect(span, segments) {
  let ok = 0;
  for (const seg of segments) {
    const lo = Math.max(span.start, seg.start);
    const hi = Math.min(span.end, seg.end);
    if (hi > lo && same(seg, span.triad)) ok += hi - lo;
  }
  return ok;
}

function fileMode(path, spans) {
  const chart = analyseChart(decode(path, FILE_RATE), FILE_RATE);
  const { segments } = chart;
  const scored = spans.filter((s) => s.triad);
  let okSeconds = 0;
  let totalSeconds = 0;
  const perChord = scored.map((span) => {
    const ok = overlapCorrect(span, segments);
    okSeconds += ok;
    totalSeconds += span.end - span.start;
    return { ...span, share: ok / (span.end - span.start), right: ok / (span.end - span.start) >= 0.5 };
  });
  // "Next" card, checked in the middle of each true chord: does it name the chord that really comes next?
  const nextChecks = [];
  for (let i = 0; i + 1 < spans.length; i += 1) {
    const truthNext = spans[i + 1].triad;
    if (!truthNext) continue;
    const t = (spans[i].start + spans[i].end) / 2;
    const index = segments.findIndex((s) => t >= s.start && t < s.end);
    const shownNext = index >= 0 ? segments[index + 1] ?? null : segments.find((s) => s.start > t) ?? null;
    nextChecks.push({ at: t, expected: truthNext, shown: shownNext, ok: same(shownNext, truthNext) });
  }
  return {
    segments, key: chart.key, bpm: chart.beatSeconds ? 60 / chart.beatSeconds : null,
    perChord, chordsRight: perChord.filter((c) => c.right).length, chordsTotal: perChord.length,
    timeAccuracy: totalSeconds ? okSeconds / totalSeconds : null,
    nextRight: nextChecks.filter((c) => c.ok).length, nextTotal: nextChecks.length, nextChecks,
  };
}

function liveMode(path, spans) {
  const samples = decode(path, MIC_RATE);
  const tracker = createHarmonyTracker({ sampleRate: MIC_RATE });
  let state = initialHarmony;
  const predictions = [];
  let seen = 0;
  for (let start = 0; start < samples.length; start += MIC_CHUNK) {
    const events = tracker.push(samples.subarray(start, start + MIC_CHUNK));
    if (!events.length) continue;
    state = applyHarmonyEvents(state, events);
    if (state.changes.length && state.changes.at(-1).id !== seen) {
      seen = state.changes.at(-1).id;
      const now = state.changes.at(-1);
      const guess = predictNext(state.changes, state.key);
      predictions.push({ at: start / MIC_RATE, changeTime: now.time, now, guess, key: state.key });
    }
  }
  const changes = state.changes;
  // Score each confirmed change: was "now" right, and did the guess match the chord that truly follows?
  const scored = predictions.map((p, i) => {
    // The change is dated from its first beat; the true chord sounding then is the one the "now" card names.
    const t = p.changeTime + 0.15;
    const truthIndex = spans.findIndex((s) => t >= s.start && t < s.end);
    const truthNow = truthIndex >= 0 ? spans[truthIndex] : null;
    const truthNext = truthIndex >= 0 ? spans[truthIndex + 1] ?? null : null;
    // The guess appears only once the change is confirmed; if the next chord has already begun, it came too late to help.
    const inTime = Boolean(truthNext) && p.at < truthNext.start;
    const heardNext = changes[changes.findIndex((c) => c.id === p.now.id) + 1] ?? null;
    return {
      ...p, truthNow, truthNext,
      nowOk: Boolean(truthNow?.triad) && same(p.now, truthNow.triad),
      guessOk: Boolean(truthNext?.triad) && same(p.guess, truthNext.triad), inTime,
      guessMatchesHeard: same(p.guess, heardNext),
      scorable: Boolean(truthNext?.triad),
    };
  });
  const scorable = scored.filter((s) => s.scorable && s.guess);
  // Did each true chord show up as a confirmed change at all (and how late)?
  const found = spans.filter((s) => s.triad).map((span) => {
    const hit = changes.find((c) => same(c, span.triad) && c.time < span.end + 0.25 && c.time >= span.start - 0.75);
    const shownAt = hit ? predictions.find((p) => p.now.id === hit.id)?.at ?? null : null;
    return { span, hit: Boolean(hit), delay: shownAt === null ? null : shownAt - span.start };
  });
  return {
    changes, predictions: scored,
    chordsFound: found.filter((f) => f.hit).length, chordsTotal: found.length,
    medianDelay: median(found.filter((f) => f.delay !== null).map((f) => f.delay)),
    nowRight: scored.filter((s) => s.nowOk).length, nowTotal: scored.length,
    guessRight: scorable.filter((s) => s.guessOk).length, guessTotal: scorable.length,
    guessInTime: scorable.filter((s) => s.inTime).length, guessRightInTime: scorable.filter((s) => s.guessOk && s.inTime).length,
    guessAfterLoopRight: scorable.filter((s) => s.guessOk && s.guess.basis === 'pattern').length,
    bases: countBy(scorable.map((s) => s.guess.basis)),
  };
}

const median = (v) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] : null);
const countBy = (v) => v.reduce((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});

export function evaluate(charts, dirs) {
  return dirs.map((dir) => ({
    dir: basename(dir),
    clips: charts.map((clip) => {
      const path = join(dir, `${clip.id}.wav`);
      const spans = truthSpans(clip.chart);
      return { id: clip.id, clip, spans, file: fileMode(path, spans), live: liveMode(path, spans) };
    }),
  }));
}

if (process.argv[1] && process.argv[1].endsWith('chord_eval.mjs')) {
  const args = process.argv.slice(2);
  const jsonAt = args.indexOf('--json');
  const jsonOut = jsonAt >= 0 ? args.splice(jsonAt, 2)[1] : null;
  const [chartsPath, ...dirs] = args;
  const charts = JSON.parse(readFileSync(chartsPath, 'utf8'));
  const results = evaluate(charts, dirs);
  const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');
  for (const { dir, clips } of results) {
    console.log(`\n## ${dir}`);
    for (const { id, file, live } of clips) {
      console.log(`${id}: file ${file.chordsRight}/${file.chordsTotal} chords, ${pct(file.timeAccuracy * 1000, 1000)} time, next ${file.nextRight}/${file.nextTotal} | live found ${live.chordsFound}/${live.chordsTotal}, now ${live.nowRight}/${live.nowTotal}, guess ${live.guessRight}/${live.guessTotal} (in time ${live.guessRightInTime}/${live.guessInTime}) ${JSON.stringify(live.bases)}`);
      console.log(`   chart: ${file.segments.map((s) => `${name(s)}@${s.start.toFixed(1)}`).join(' ')}`);
      console.log(`   live : ${live.predictions.map((p) => `${name(p.now)}→${name(p.guess)}${p.scorable ? (p.guessOk ? '✓' : '✗') : ''}`).join(' ')}`);
    }
  }
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify(results, (k, v) => (v instanceof Float32Array ? undefined : v), 1));
}
