import { describe, expect, test } from 'vitest';
import { CONFIRM_SECONDS, applyHarmonyEvents, initialHarmony } from '../src/harmony/state.js';
import { createHarmonyTracker, trackerChord } from '../src/harmony/tracker.js';
import { feed, noise, tones } from './fixtures/synth.js';

const RATE = 48000;
const chord = (root, quality, isClear = true) => ({ root, quality, isClear, label: `${root} ${quality}` });
const held = (time, c) => ({ type: 'chord', time, chord: c });
const beat = (time, c) => ({ type: 'beat', time, bpm: 120, chord: c, key: null });

/** Chords AR would show over time: the latest confirmed change after each batch of events. */
function shown(samples, chunk = 2048) {
  const tracker = createHarmonyTracker({ sampleRate: RATE });
  let state = initialHarmony;
  const timeline = [];
  for (let i = 0; i < samples.length; i += chunk) {
    state = applyHarmonyEvents(state, tracker.push(samples.subarray(i, i + chunk)));
    timeline.push({ time: (i + chunk) / RATE, now: state.changes.at(-1) ?? null });
  }
  return timeline;
}
const concat = (...parts) => {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const nowAt = (timeline, t) => timeline.findLast((row) => row.time <= t)?.now;

describe('chords confirmed by how long they hold (no beat needed)', () => {
  test('a chord held for CONFIRM_SECONDS becomes the current chord, dated from when it started', () => {
    const state = applyHarmonyEvents(initialHarmony, [held(1, chord(0, 'major')), held(1 + CONFIRM_SECONDS, chord(0, 'major'))]);
    expect(state.changes).toHaveLength(1);
    expect(state.changes[0]).toMatchObject({ root: 0, quality: 'major', time: 1 });
  });

  test('a short blip, an unclear chord or silence does not change it', () => {
    const events = [held(0, chord(0, 'major')), held(1, chord(0, 'major')), held(1.1, chord(7, 'major')),
      held(1.2, chord(0, 'major')), held(1.3, chord(5, 'major', false)), held(2, null), held(3, null)];
    const state = applyHarmonyEvents(initialHarmony, events);
    expect(state.changes.map((c) => c.root)).toEqual([0]);
  });

  test('the next beat after a held change is marked as a change for the light pulse', () => {
    const state = applyHarmonyEvents(initialHarmony, [held(0, chord(0, 'major')), held(0.5, chord(0, 'major')), beat(0.6, null), beat(1.1, null)]);
    expect(state.beats.map((b) => b.isChange)).toEqual([true, false]);
  });

  test('beat and held confirmation agree instead of adding the same chord twice', () => {
    const c = chord(0, 'major');
    const state = applyHarmonyEvents(initialHarmony, [beat(0.5, c), held(0.6, c), beat(1, c), held(1.2, c)]);
    expect(state.changes).toHaveLength(1);
  });
});

describe('trackerChord', () => {
  test('folds richer chord qualities into major and minor and keeps the full name', () => {
    expect(trackerChord({ root: 7, quality: '7', score: 0.9, isClear: true, symbol: 'G:7', bass: 7 }))
      .toMatchObject({ root: 7, quality: 'major', isClear: true, detail: 'G:7' });
    expect(trackerChord({ root: 9, quality: 'm7', score: 0.9, isClear: true, symbol: 'A:min7', bass: null }).quality).toBe('minor');
    expect(trackerChord(null)).toBeNull();
  });
});

describe('tracker on music without drums', () => {
  const C = [48, 60, 64, 67];
  const Am = [45, 57, 60, 64];
  const F = [41, 57, 60, 65];

  test('shows sustained chords with no beat at all', () => {
    const timeline = shown(concat(tones(C, 2, RATE), tones(Am, 2, RATE), tones(F, 2, RATE)));
    expect(nowAt(timeline, 1.9)).toMatchObject({ root: 0, quality: 'major' });
    expect(nowAt(timeline, 3.9)).toMatchObject({ root: 9, quality: 'minor' });
    expect(nowAt(timeline, 5.9)).toMatchObject({ root: 5, quality: 'major' });
  });

  test('a new chord shows within a second', () => {
    const timeline = shown(concat(tones(C, 2, RATE), tones(Am, 2, RATE)));
    expect(nowAt(timeline, 3)).toMatchObject({ root: 9 });
  });

  test('hears low-register chords (bass in octave 1, chord in octave 2–3)', () => {
    const low = (notes) => tones(notes.map((m) => m - 12), 2, RATE, 0.12);
    const timeline = shown(concat(low(C), low(Am)));
    expect(nowAt(timeline, 1.9)).toMatchObject({ root: 0, quality: 'major' });
    expect(nowAt(timeline, 3.9)).toMatchObject({ root: 9, quality: 'minor' });
  });

  test('hears quiet music over a noise floor (about −50 dBFS music, −75 dBFS noise)', () => {
    const hiss = noise(3);
    const quiet = concat(tones(C, 2, RATE, 0.003), tones(Am, 2, RATE, 0.003)).map((x) => x + 0.0002 * hiss());
    const timeline = shown(quiet);
    expect(nowAt(timeline, 1.9)).toMatchObject({ root: 0, quality: 'major' });
    expect(nowAt(timeline, 3.9)).toMatchObject({ root: 9, quality: 'minor' });
  });
});
