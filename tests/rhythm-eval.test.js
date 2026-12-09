import { expect, it } from 'vitest';
import { CLEAN, beatAccuracy, tempoAccuracy, runRhythmEval } from '../src/sound/eval/runRhythm.js';
import { rhythmCases } from '../src/sound/eval/rhythmCases.js';
import { rhythmMarkdown, rhythmVerification } from '../src/sound/eval/rhythmReport.js';
import { DEGRADATIONS } from '../src/sound/eval/degrade.js';

it('uses one-to-one ±70 ms matching and metrical factors for Acc2', () => {
  expect(beatAccuracy([1, 1.5], [.95, 1.02, 1.55])).toEqual({ matched: 2, expected: 2, predicted: 3, f1: .8 });
  expect(beatAccuracy([1], [1.071]).f1).toBe(0);
  expect(tempoAccuracy(180, 90)).toEqual({ acc1: 0, acc2: 1, cause: 'Half time' });
  expect(tempoAccuracy(180, 60).acc2).toBe(1);
  expect(tempoAccuracy(180, null).cause).toBe('Pulse unavailable');
});

it('scores representative clean rhythms and reports alternate metrical levels', () => {
  const selected = new Set(['click-120', 'click-180', 'strong-level-80', 'straight-drums', 'syncopated-drums', 'pad']);
  const clips = rhythmCases(48000, (id) => selected.has(id));
  const report = runRhythmEval({ clips, conditions: [CLEAN], date: '2026-12-09' });
  const [clean] = report.results;
  expect(clean.metrics).toMatchObject({ acc1: 1, acc2: 1, clarityOrder: 1, syncopationOrder: 1 });
  expect(clean.metrics.beatF1).toBeGreaterThan(.8);
  expect(clean.metrics.strengthCorrelation).toBeGreaterThan(.90);
  const rendered = rhythmMarkdown(report);
  expect(rendered).toContain('±70 ms');
  expect(rhythmVerification(report)['rhythm.tempo'].status).toBe('tested');
}, 15000);

it('evaluates each degradation with a supplied clip', () => {
  const clips = rhythmCases(48000, (id) => id === 'click-180').map((clip) => ({
    ...clip, samples: clip.samples.subarray(0, 5 * 48000),
  }));
  const report = runRhythmEval({ clips, conditions: [CLEAN, ...DEGRADATIONS] });
  expect(report.results).toHaveLength(11);
  expect(report.results[0].details[0].alternatives.some(({ bpm }) => Math.abs(bpm - 90) < 2)).toBe(true);
  expect(rhythmMarkdown(report)).toContain('Phone mic');
}, 15000);
