import { expect, it, vi } from 'vitest';
import { createNoteWorkerClient } from '../src/sound/notes/noteWorkerClient.js';
import { createLensReceiver } from '../src/sound/lensReceiver.js';
import { noteCases } from '../src/sound/eval/noteCases.js';
import { evaluateNoteClip, runNoteEvaluation, notesMarkdown, notesVerification, scoreNoteEvents } from '../src/sound/eval/runNotes.js';
import { fallbackActivations } from '../src/sound/notes/fallback.js';
import { DEGRADATIONS } from '../src/sound/eval/degrade.js';

const RATE = 22050;
const clean = { id: 'clean', label: 'Clean', apply: (samples) => samples };
const batch = (start) => Array.from({ length: 8 }, (_, i) => ({
  t: start + i * 12, pitches: [{ midi: 60, cents: 0, activation: .8, onset: .6, velocity: .6 }],
}));

it('discards results from a previous source and closes notes on a short final window', () => {
  const port = { postMessage: vi.fn(), terminate: vi.fn() };
  const client = createNoteWorkerClient(() => port);
  const previous = vi.fn();
  const after = vi.fn();
  const one = client.reset(RATE, previous);
  one.push(new Float32Array(2 * RATE), 2000, { key: null, tuning: 0 });
  const old = port.postMessage.mock.lastCall[0];
  const two = client.reset(RATE, after);
  two.push(new Float32Array(RATE / 2), 3500, { key: null, tuning: -31.8 });
  two.finish();
  port.onmessage({ data: { id: old.id, frames: batch(200), source: 'basic-pitch', inferenceMs: 60 } });
  const job = port.postMessage.mock.lastCall[0];
  expect(previous).not.toHaveBeenCalled();
  expect(job.tuning).toBe(-31.8);
  expect(job.window.final).toBe(true);
  port.onmessage({ data: { id: job.id, frames: batch(3020), source: 'basic-pitch', inferenceMs: 60 } });
  expect(after).toHaveBeenCalledWith([expect.objectContaining({ midi: 60, t0: 3020, t1: 3500 })], 'basic-pitch', true);
  expect(after).toHaveBeenCalledOnce();
});

it('recovers in the lens worker after a note worker crash', () => {
  const port = { postMessage: vi.fn(), terminate: vi.fn() };
  const client = createNoteWorkerClient(() => port);
  const post = vi.fn();
  const receive = createLensReceiver(post, client);
  receive({ type: 'reset', generation: 2, sampleRate: RATE });
  receive({ type: 'chunk', generation: 2, t: 2000, samples: new Float32Array(RATE * 2), clip: 'test', elapsed: 2 });
  port.onerror();
  receive({ type: 'finish', generation: 2 });
  expect(port.terminate).toHaveBeenCalled();
  expect(post.mock.lastCall[0]).toMatchObject({ noteSource: 'spectral', noteHistory: [] });
});

it('switches subsequent note jobs to nonoverlapping windows when they exceed the CPU allowance', () => {
  const port = { postMessage: vi.fn() };
  const client = createNoteWorkerClient(() => port);
  const source = client.reset(RATE, vi.fn());
  source.push(new Float32Array(2 * RATE), 2000, { key: null, tuning: 0 });
  const initial = port.postMessage.mock.lastCall[0];
  port.onmessage({ data: { id: initial.id, frames: [], source: 'basic-pitch', inferenceMs: 270 } });
  source.push(new Float32Array(RATE), 3000, { key: null, tuning: 0 });
  const next = port.postMessage.mock.lastCall[0];
  port.onmessage({ data: { id: next.id, frames: [], source: 'basic-pitch', inferenceMs: 270 } });
  source.push(new Float32Array(RATE), 4000, { key: null, tuning: 0 });
  const slower = port.postMessage.mock.lastCall[0];
  expect(initial.window.commitEnd - initial.window.commitStart).toBe(1000);
  expect(slower.window.commitEnd - slower.window.commitStart).toBeGreaterThan(1900);
});

it('runs the generated note score through the reporting pipeline and separates fallback verification', async () => {
  const report = await runNoteEvaluation({
    date: '2026-12-09', source: 'Spectral estimate', predict: fallbackActivations,
    clips: noteCases().filter(({ id }) => id === 'c-major' || id === 'silence'),
    conditions: [clean, DEGRADATIONS[1]],
  });
  expect(report.results[0].onset.f1).toBe(1);
  expect(report.results[0].offset.f1).toBe(1);
  expect(report.results[0].pitchMae).toBeLessThan(.05);
  expect(notesMarkdown(report)).toContain('10 dB SNR');
  expect(notesVerification(report)).toEqual({});
  const simulatedModel = { ...report, source: 'Basic Pitch ONNX' };
  expect(notesVerification(simulatedModel)['pitch.height'].status).toBe('tested');
});

it('scores notes beyond the lifetime of the live roll and measures pedal-extended releases separately', async () => {
  const notes = [{ midi: 60, t0: 100, t1: 220, sustainEnd: 450 }, { midi: 60, t0: 14500, t1: 14620 }];
  const clip = { id: 'long', seconds: 15, samples: new Float32Array(15 * 48000), notes };
  const result = await evaluateNoteClip(clip, clean, ({ commitStart, commitEnd }) =>
    Array.from({ length: Math.ceil((commitEnd - commitStart) / 10) }, (_, i) => {
      const t = commitStart + i * 10;
      const pitches = notes.some(({ t0, t1 }) => t0 <= t && t < t1)
        ? [{ midi: 60, activation: .9, velocity: .6, onset: 0, cents: 0 }] : [];
      return { t, pitches };
    }));
  expect(result.events.map(({ t0 }) => t0)).toEqual([100, 14500]);
  expect(result.offset.f1).toBe(1);
  expect(result.sustainOffset.f1).toBe(.5);
  expect(scoreNoteEvents(result.events, clip, [{ t0: 180, t1: 450 }]).sustainOffset.f1).toBe(1);
});
