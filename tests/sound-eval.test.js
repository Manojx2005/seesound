import { expect, it } from 'vitest';
import { pickScores } from '../src/genre/scoring.js';
import { RELEVANT_LABELS } from '../src/genre/taxonomy.js';
import { pickAstScores, AST_HEADS } from '../src/sound/extractors/semantic.js';
import { createLensReceiver } from '../src/sound/lensReceiver.js';
import { createLevelMeter } from '../src/sound/extractors/level.js';
import { REFERENCES } from '../src/sound/references.js';
import { syntheticCases, RATE } from '../src/sound/eval/cases.js';
import { DEGRADATIONS } from '../src/sound/eval/degrade.js';
import { runSynthetic } from '../src/sound/eval/runEval.js';
import { markdownReport, verificationFor } from '../src/sound/eval/report.js';
import { calibration, tone } from '../src/sound/eval/synthetic.js';
import labels from './fixtures/audioset-labels.json';

it('runs the synthetic suite in Vitest with all metric families and each degradation', () => {
  const cases = syntheticCases();
  const representative = cases.filter(({ id }) => ['mono-1kHz--23', 'amplitude-steps', 'a-432', 'note-0', 'triad-0',
    'partials-3', 'sine-and-noise-10', 'click-120', 'cadence-0'].includes(id) || id.startsWith('tone-and-clicks-'));
  const clean = { id: 'clean', label: 'Clean', apply: (samples) => samples };
  const report = runSynthetic({ clips: representative, conditions: [clean], date: '2026-12-09' });
  const degraded = runSynthetic({ clips: [{
    id: 'short-tone', samples: tone(440, 0.3, RATE), expected: { 'timbre.richness': 1 },
  }], conditions: [clean, ...DEGRADATIONS] });
  expect(degraded.conditions).toHaveLength(DEGRADATIONS.length + 1);
  expect(report.hops).toBeGreaterThan(1000);
  expect(report.costs['lens total']).toBeGreaterThan(0);
  expect(report.rows.find(({ id }) => id === 'level.loudnessMomentary').cpuMicros).toBeGreaterThan(0);
  expect(Object.values(degraded.details)).toHaveLength(12);
  expect(report.rows.find(({ id }) => id === 'rhythm.onsetRate').results.clean).toBeLessThanOrEqual(0.1);
  expect(report.rows.find(({ id }) => id === 'pitch.classes[12]').results.clean).toBe(1);
  expect(report.rows.find(({ id }) => id === 'harmony.chord').results.clean).toBe(1);
  expect(report.rows.find(({ id }) => id === 'tuning.offsetCents').results.clean).toBeLessThan(3);
  expect(report.rows.find(({ id }) => id === 'timbre.percussiveLoudness').results.clean).toBeGreaterThan(0.9);
  expect(report.rows.find(({ id }) => id === 'mood.happy').status).toBe('unverified');
  expect(markdownReport(degraded)).toContain('Phone mic');
  expect(markdownReport(degraded)).toContain('RT60 3 s');
  expect(verificationFor(report.rows)['level.loudnessShortTerm'].status).toBe('tested');
}, 60000);

it('preserves all 527-logit genre behaviour and maps each requested AudioSet head', () => {
  const logits = Object.values(labels).map((_, i) => (i % 20) - 10);
  const result = pickAstScores(logits, labels);
  expect(result.scores).toEqual(pickScores(logits, labels, RELEVANT_LABELS));
  for (const head of AST_HEADS) {
    expect(result.heads[head.group][head.labels[0]]).toBeGreaterThan(0);
  }
});

it('ignores obsolete chunks and publishes from the worker at no more than 15 fps', () => {
  const frames = [];
  const send = createLensReceiver((message) => frames.push(message));
  send({ type: 'reset', sampleRate: RATE, generation: 2, trackHere: true });
  const samples = calibration(-23, 2048 / RATE, RATE);
  const model = { heads: { mood: { 'Happy music': 0.72 } } };
  send({ type: 'chunk', generation: 1, samples, t: 0, model });
  for (const t of [0, 43, 86, 129, 172]) send({ type: 'chunk', generation: 2, samples, t, model });
  expect(frames.map(({ frame }) => frame.t)).toEqual([0, 86, 172]);
  expect(frames[0].frame.params['mood.happy'].raw).toBe(0.72);
  send({ type: 'reset', sampleRate: RATE, generation: 3, trackHere: false });
  send({ type: 'chunk', generation: 3, samples, t: 173 });
  expect(frames.at(-1).frame.params['mood.happy'].raw).toBeNull();
});

it('generates each local reference at the capture rate', () => {
  expect(REFERENCES).toHaveLength(7);
  for (const clip of REFERENCES) {
    const samples = clip.samples(11025);
    expect(samples.length).toBeGreaterThanOrEqual(5 * 11025);
    expect(samples.every((x) => Math.abs(x) <= 1)).toBe(true);
  }
});

it.each([
  [1.34, 1.66, 'shortTerm', 9],
  [0.18, 0.22, 'momentary', 12],
])('passes the native-rate mono equivalent of the periodic EBU window check', (loud, quiet, window) => {
  const rate = 44100;
  const meter = createLevelMeter(rate);
  const audio = tone(1000, 15, rate, Math.SQRT2 * 0.1).map((x, i) =>
    (i % Math.round((loud + quiet) * rate)) < Math.round(loud * rate) ? x : x * 10 ** (-10 / 20));
  const measured = [];
  for (let i = 0; i < audio.length; i += 1024) {
    const sample = meter.push(audio.subarray(i, i + 1024));
    if (i / rate >= 4) measured.push(sample[window]);
  }
  expect(Math.max(...measured.map((x) => Math.abs(x + 23)))).toBeLessThan(0.1);
});
