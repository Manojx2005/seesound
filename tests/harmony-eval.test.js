import { expect, it } from 'vitest';
import { harmonyCases } from '../src/sound/eval/harmonyCases.js';
import { CLEAN, keyAgreement, runHarmonyEval } from '../src/sound/eval/runHarmony.js';
import { harmonyMarkdown, harmonyVerification } from '../src/sound/eval/harmonyReport.js';
import { DEGRADATIONS } from '../src/sound/eval/degrade.js';

it('passes the generated chord, tension, interval and change-rate accuracy targets', () => {
  const clips = harmonyCases(48000, (id) => id.startsWith('chord-0-') || id.startsWith('dyad-') ||
    ['cadence-major-0', 'cadence-minor-9', 'paced', 'tritone-substitution'].includes(id));
  const report = runHarmonyEval({ clips, conditions: [CLEAN], date: '2026-12-09' });
  const { metrics } = report.results[0];
  expect(metrics.majmin).toBeGreaterThanOrEqual(.80);
  expect(metrics.sevenths).toBeGreaterThanOrEqual(.60);
  expect(metrics.keyProfiles[report.defaultProfile].key).toBeGreaterThanOrEqual(.85);
  expect(metrics.interval).toBe(1);
  expect(metrics.tension).toBe(1);
  expect(metrics.consonance).toBe(1);
  expect(metrics.changeRate).toBeLessThanOrEqual(.10);
  expect(harmonyVerification(report)['harmony.chord'].status).toBe('tested');
  expect(report.microsecondsPerHop['harmony.chord']).toBeGreaterThan(0);
  expect(harmonyMarkdown(report)).toContain('MIREX key');
}, 15000);

it('preserves timing and cause information for degraded chord spans', () => {
  const clips = harmonyCases(48000, (id) => id === 'inversion-maj7-1');
  const report = runHarmonyEval({ clips, conditions: [CLEAN, ...DEGRADATIONS] });
  expect(report.results).toHaveLength(11);
  const [{ chordSegments }] = report.results[0].details;
  expect(chordSegments.some(({ cause, start, end }) => cause === 'Chord unavailable' && end > start)).toBe(true);
  expect(chordSegments.some(({ observed, expected }) => observed === expected && expected === 'C:maj7/3')).toBe(true);
  expect(harmonyMarkdown(report)).toContain('Phone mic');
}, 15000);

it('applies MIREX key credits without giving reverse fifths dominant credit', () => {
  const c = { tonic: 0, mode: 'major' };
  expect(keyAgreement(c, { tonic: 7, mode: 'major' })).toEqual({ value: .5, cause: 'Dominant' });
  expect(keyAgreement(c, { tonic: 5, mode: 'major' }).value).toBe(0);
  expect(keyAgreement(c, { tonic: 9, mode: 'minor' }).value).toBe(.3);
  expect(keyAgreement({ tonic: 9, mode: 'minor' }, c).value).toBe(.3);
  expect(keyAgreement(c, { tonic: 0, mode: 'minor' }).value).toBe(.2);
  expect(keyAgreement(c, null).value).toBe(0);
});
