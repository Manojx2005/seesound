import { describe, expect, it } from 'vitest';
import { spellNote } from '../src/sound/notes/spelling.js';
import { createNoteTracker } from '../src/sound/notes/noteTracker.js';
import { decodeActivations, NOTE_BINS, CONTOUR_BINS, BASIC_PITCH, BASIC_PITCH_FRAME_MS } from '../src/sound/notes/transcriber.js';
import { createNoteStream } from '../src/sound/notes/noteStream.js';
import { fallbackActivations } from '../src/sound/notes/fallback.js';
import { makePhrase, noteScores } from '../src/sound/eval/noteCases.js';
import { createLensEngine } from '../src/sound/lensEngine.js';
import { isLensFrame } from '../src/sound/lensFrame.js';

describe('note spelling', () => {
  it('spells enharmonic notes by key and includes fixed and movable solfège', () => {
    expect(spellNote(61, { tonic: 2, mode: 'major', confidence: .2 })).toMatchObject({ letter: 'C♯4', fixedDo: 'ド♯4', fixedDoLatin: 'Do♯4', movableDo: 'Ti' });
    expect(spellNote(61, { tonic: 1, mode: 'major', confidence: .2 })).toMatchObject({ letter: 'D♭4', fixedDo: 'レ♭4', fixedDoLatin: 'Re♭4', movableDo: 'Do' });
    expect(spellNote(61, null)).toMatchObject({ letter: 'C♯4', movableDo: null });
    expect(spellNote(60, { tonic: 6, mode: 'major', confidence: .2 })).toMatchObject({ letter: 'B♯3', fixedDo: 'シ♯3' });
  });

  it('covers every pitch class, key mode, spelling direction and octave boundary', () => {
    for (const mode of ['major', 'minor']) for (let tonic = 0; tonic < 12; tonic += 1) {
      for (let midi = 60; midi < 72; midi += 1) for (const direction of [-1, 1]) {
        const spelling = spellNote(midi, { tonic, mode, confidence: .2 }, direction);
        expect(spelling.letter).toMatch(/^[A-G][♯♭]{0,2}[345]$/);
        expect(spelling.movableDo).toBeTruthy();
      }
    }
    const c = { tonic: 0, mode: 'major', confidence: .2 };
    expect(spellNote(68, c, 1).letter).toBe('G♯4');
    expect(spellNote(68, c, -1).letter).toBe('A♭4');
  });
});

const note = (midi, activation = .8, onset = 0) => ({ midi, activation, onset, cents: 2, velocity: .6 });
const frames = (start, stop, pitches) => Array.from({ length: Math.ceil((stop - start) / 10) },
  (_, i) => ({ t: start + i * 10, pitches }));

it('holds notes through brief dips, preserves IDs through overlap and separates repeated attacks', () => {
  const tracker = createNoteTracker();
  const key = { tonic: 0, mode: 'major', confidence: .2 };
  tracker.consume(frames(100, 300, [note(60), note(64)]), key);
  const initial = tracker.snapshot(300);
  expect(initial.map(({ midi, t0, t1 }) => [midi, t0, t1])).toEqual([[60, 100, null], [64, 100, null]]);
  tracker.consume(frames(250, 330, []), key);
  tracker.consume(frames(330, 400, [note(60), note(64)]), key);
  expect(tracker.snapshot(400).map(({ id }) => id)).toEqual(initial.map(({ id }) => id));
  tracker.consume([{ t: 400, pitches: [note(60, .8, .85), note(64)] }], key);
  tracker.consume(frames(410, 470, [note(60), note(64)]), key);
  tracker.consume(frames(470, 550, []), key);
  const completed = tracker.snapshot(550);
  expect(completed.map(({ midi, t0, t1 }) => [midi, t0, t1])).toEqual([[60, 100, 400], [64, 100, 470], [60, 400, 470]]);
  expect(new Set(completed.map(({ id }) => id)).size).toBe(3);
  expect(tracker.snapshot(1600)).toEqual([]);
});

it('ignores invalid and sub-50 ms activations and flushes a confirmed final note', () => {
  const tracker = createNoteTracker();
  tracker.consume(frames(0, 40, [note(40), note(NaN)]), null);
  tracker.consume(frames(40, 130, []), null);
  tracker.consume(frames(130, 270, [note(60)]), null);
  tracker.finish(270);
  expect(tracker.snapshot(270)).toEqual([expect.objectContaining({ midi: 60, t0: 130, t1: 270 })]);
});

it('keeps a held note across a missing window without inventing an offset for the gap', () => {
  const tracker = createNoteTracker();
  tracker.consume(frames(100, 500, [note(60)]), null);
  const held = tracker.snapshot(500)[0];
  tracker.consume(frames(1450, 1640, [note(60)]), null);
  expect(tracker.snapshot(1640)).toEqual([expect.objectContaining({ id: held.id, t0: 100, t1: null })]);
});

it('uses model attacks to start notes and backdates releases past a decaying tail', () => {
  const tracker = createNoteTracker();
  const consume = (batch) => tracker.consume(batch.map((frame) => ({ ...frame, source: 'basic-pitch' })), null);
  consume(frames(0, 100, []));
  consume(frames(100, 170, [note(60, .6)]));
  expect(tracker.snapshot(170)).toEqual([]);
  consume([{ t: 170, pitches: [note(60, .5, .9)] }]);
  consume(frames(180, 260, [note(60, .95)]));
  consume(frames(260, 280, [note(60, .5)]));
  consume(frames(280, 320, [note(60, .95)]));
  consume(frames(320, 450, [note(60, .55)]));
  expect(tracker.snapshot(450)).toEqual([
    expect.objectContaining({ midi: 60, t0: 170 + BASIC_PITCH_FRAME_MS, t1: 320 }),
  ]);
});

it('decodes named ONNX outputs, commits only the owned window and corrects detuning before rounding', () => {
  const data = new Float32Array(10 * NOTE_BINS);
  const contour = new Float32Array(10 * CONTOUR_BINS);
  data[3 * NOTE_BINS + 48] = .8;
  contour[3 * CONTOUR_BINS + 48 * 3 - 1] = .9;
  const readings = decodeActivations({ note: data, onset: data, contour }, {
    windowStart: 100, commitStart: 130, commitEnd: 150, tuning: -30,
  });
  expect(readings.map(({ t }) => t)).toHaveLength(2);
  expect(readings[0].source).toBe('basic-pitch');
  expect(readings[0].pitches[0]).toMatchObject({ midi: 69, cents: expect.closeTo(-3.333, 2), activation: expect.closeTo(.8, 4) });
  expect(() => decodeActivations({ note: new Float32Array(2), onset: new Float32Array(2) }, {
    windowStart: 0, commitStart: 0, commitEnd: 50, tuning: 0,
  })).toThrow();
});

it('keeps edge activations but suppresses artificial retriggers in slower window mode', () => {
  const note = new Float32Array(10 * NOTE_BINS).fill(.8);
  const contour = new Float32Array(10 * CONTOUR_BINS);
  const inputs = { note, onset: note, contour };
  const window = { windowStart: 1000, commitStart: 1000, commitEnd: 1120, suppressEdgeOnsets: true };
  const readings = decodeActivations(inputs, window);
  expect(readings[0].pitches[0]).toMatchObject({ onset: 0, activation: expect.closeTo(.8, 4) });
  expect(readings.at(-1).pitches[0].onset).toBeCloseTo(.8, 4);
});

it('assigns each second to one overlapped window and pads short endings', () => {
  const rate = BASIC_PITCH.sampleRate;
  const stream = createNoteStream(rate);
  stream.push(new Float32Array(rate).fill(0.5), 5000);
  expect(stream.take()).toBeNull();
  stream.push(new Float32Array(rate).fill(0.25), 6000);
  const a = stream.take();
  expect(a).toMatchObject({ windowStart: 3500, commitStart: 4000, commitEnd: 5000, final: false });
  expect(a.audio[0]).toBe(0);
  expect(a.audio[rate / 2]).toBe(0.5);
  stream.finish();
  const b = stream.take();
  expect(b).toMatchObject({ windowStart: 4500, commitStart: 5000, commitEnd: 6000, final: true });
  expect(b.audio.at(-1)).toBe(0);
  expect(stream.take()).toBeNull();
});

it('retains the beginning of a five-second reference while the model warms up', () => {
  const rate = BASIC_PITCH.sampleRate;
  const stream = createNoteStream(rate);
  stream.push(new Float32Array(5 * rate).fill(.1), 5000);
  expect(stream.take().commitStart).toBe(0);
});

it('finds generated polyphony and validates a live LensFrame with the new parameter kinds', () => {
  const score = [
    { midi: 60, t0: 300, t1: 1000 }, { midi: 64, t0: 300, t1: 1000 }, { midi: 67, t0: 300, t1: 1000 },
  ];
  const samples = makePhrase(score, 1.5, BASIC_PITCH.sampleRate, -31.8);
  const stream = createNoteStream(BASIC_PITCH.sampleRate);
  stream.push(samples, 1500);
  stream.finish();
  const tracker = createNoteTracker();
  for (let chunk = stream.take(); chunk; chunk = stream.take()) tracker.consume(fallbackActivations(chunk, -31.8), null);
  tracker.finish(1500);
  const notes = tracker.snapshot(1500);
  expect(noteScores(notes, score).f1).toBe(1);
  const engine = createLensEngine({ sampleRate: BASIC_PITCH.sampleRate });
  engine.receiveNotes(tracker.snapshot(800), null, 800);
  const snapshot = engine.frame(800);
  expect(isLensFrame(snapshot)).toBe(true);
  expect(snapshot.params['notes.events'].raw).toHaveLength(3);
});
