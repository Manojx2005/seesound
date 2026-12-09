import { expect, it } from 'vitest';
import { toLensFrame } from '../src/sound/lensFrame.js';
import { createReview } from '../src/sound/review.js';
import { addReviews, parseReview, reviewAgreement } from '../src/sound-lab/reports.js';
import { createFrameRecorder, sessionCsv, sessionJson } from '../src/sound-lab/recording.js';
import { referenceComparison } from '../src/sound/references.js';

const entry = { clip: 'reference/a4-440', t: 2.5, param: 'tuning.offsetCents', shown: .2, verdict: 'correct' };
const date = new Date(2026, 11, 9);

it('validates review files, removes unexpected data and counts agreement per role and parameter', () => {
  const one = createReview('musician', [entry, { ...entry, t: 3, verdict: 'unsure' }], date);
  const two = createReview('audio-engineer', [{ ...entry, verdict: 'wrong', correction: '0' }], date);
  const parsed = parseReview(JSON.stringify({ ...one, name: 'ignored' }));
  expect(parsed).toEqual(one);
  expect(() => parseReview(JSON.stringify({ ...one, role: 'unrecognised' }))).toThrow(/review/i);
  expect(() => parseReview(JSON.stringify({ ...one, verdicts: [{ ...entry, param: 'invalid' }] }))).toThrow(/verdict/i);
  expect(() => parseReview(JSON.stringify({ ...one, verdicts: [{ ...entry, t: -1 }] }))).toThrow(/verdict/i);
  const all = addReviews([one], [parsed, two]);
  expect(all).toHaveLength(2);
  const { parameters, roles } = reviewAgreement(all);
  expect(parameters['tuning.offsetCents']).toMatchObject({ correct: 1, wrong: 1, unsure: 1, agreement: .5, sessions: 2 });
  expect(roles.musician.parameters['tuning.offsetCents']).toMatchObject({ agreement: 1, unsure: 1, sessions: 1 });
  expect(roles['audio-engineer'].agreement).toBe(0);
});

it('records only given lens frames, retains late updates, and exports JSON and quoted CSV', () => {
  const capture = createFrameRecorder();
  const frame = toLensFrame(120, { 'level.rms': { raw: -23 }, 'style.genre': { raw: { top: 'rock, "live"' } } });
  capture.push({ clip: 'live', generation: 1, elapsed: .1, frame, samples: [1, 2], file: 'private.wav' });
  const revised = toLensFrame(120, { 'level.rms': { raw: -22 }, 'style.genre': { raw: { top: 'rock, "live"' } } });
  capture.push({ clip: 'live', generation: 1, elapsed: .1, frame: revised });
  capture.push({ clip: 'reference/a4-440', generation: 2, elapsed: .3, frame: toLensFrame(500) });
  const session = capture.snapshot(date);
  expect(session.frames).toHaveLength(2);
  expect(session.frames[0].frame.params['level.rms'].raw).toBe(-22);
  expect(sessionJson(session)).not.toContain('private.wav');
  expect(sessionJson(session)).not.toContain('samples');
  expect(sessionCsv(session)).toContain('clip,t,param,raw,value,confidence');
  expect(sessionCsv(session)).toContain('rock,');
  expect(sessionCsv(session)).toContain('"live",0.1,"level.rms",-22');
});

it('makes reference checks only for eligible readings in the measured part of a clip', () => {
  expect(referenceComparison('reference/lufs-minus-23', 'level.loudnessShortTerm', -23, 1)).toBeNull();
  expect(referenceComparison('reference/lufs-minus-23', 'level.loudnessShortTerm', -22.99, 3.5)).toBe(true);
  expect(referenceComparison('reference/a4-432', 'tuning.offsetCents', -20, 2.1)).toBe(false);
  expect(referenceComparison('reference/a4-440', 'notes.name', { names: [{ letter: 'A4' }] }, 2)).toBe(true);
  expect(referenceComparison('reference/a4-440', 'level.rms', -22, 4)).toBeNull();
});
