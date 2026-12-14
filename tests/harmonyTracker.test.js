import { describe, expect, test } from 'vitest';
import { BEAT_HISTORY, applyHarmonyEvents, initialHarmony } from '../src/harmony/state.js';
import { createHarmonyTracker } from '../src/harmony/tracker.js';
import { harmonyColor } from '../src/harmony/colors.js';
import { addClicks, beatTimes, feed, tones } from './fixtures/synth.js';

const RATE = 48000;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
/** Distance (s) from t to the nearest point of a grid offset + k·period. */
const offGrid = (t, offset, period) => {
  const phase = (((t - offset) % period) + period) % period;
  return Math.min(phase, period - phase);
};

describe('createHarmonyTracker on a drum + chord loop', () => {
  // 10 s of a C major triad with a click on every beat at 120 BPM, starting at 0.25 s.
  const audio = addClicks(tones([60, 64, 67], 10, RATE), beatTimes(120, 10, 0.25), RATE);
  const events = feed(createHarmonyTracker({ sampleRate: RATE }), audio);
  const beats = events.filter((e) => e.type === 'beat');

  test('emits a beat every half second once it has locked on', () => {
    expect(beats.length).toBeGreaterThanOrEqual(10);
    const gaps = beats.slice(1).map((b, i) => b.time - beats[i].time);
    expect(median(gaps)).toBeCloseTo(0.5, 1);
    expect(median(beats.map((b) => b.bpm))).toBeGreaterThan(117);
    expect(median(beats.map((b) => b.bpm))).toBeLessThan(123);
  });

  test('beats line up with the clicks', () => {
    const misses = beats.map((b) => offGrid(b.time, 0.25, 0.5));
    expect(median(misses)).toBeLessThan(0.06);
  });

  test('each beat carries the chord heard since the previous one', () => {
    const cMajor = beats.filter((b) => b.chord?.root === 0 && b.chord.quality === 'major' && b.chord.isClear);
    expect(cMajor.length / beats.length).toBeGreaterThan(0.8);
  });

  test('ticks report key, tempo and the current chord regularly', () => {
    const ticks = events.filter((e) => e.type === 'tick');
    expect(ticks.length).toBeGreaterThan(15);
    const last = ticks.at(-1);
    expect(last.key).not.toBeNull();
    expect(last.chord).toMatchObject({ root: 0, quality: 'major' });
  });
});

describe('createHarmonyTracker on a chord progression', () => {
  // C – Am – F – G, one 4/4 bar (2 s at 120 BPM) each, played twice, with a click on every beat.
  const BARS = [[[60, 64, 67], 0, 'major'], [[57, 60, 64], 9, 'minor'], [[53, 57, 60], 5, 'major'], [[55, 59, 62], 7, 'major']];
  const bar = 2;
  const parts = [...BARS, ...BARS].map(([notes]) => tones(notes, bar, RATE));
  const audio = new Float32Array(parts.length * bar * RATE);
  parts.forEach((part, i) => audio.set(part, i * bar * RATE));
  addClicks(audio, beatTimes(120, audio.length / RATE - 0.01, 0), RATE);
  const beats = feed(createHarmonyTracker({ sampleRate: RATE }), audio).filter((e) => e.type === 'beat');

  test('each beat is coloured by the chord of its bar', () => {
    // A beat's chord covers the half second before it, so look up the bar in the middle of that span.
    const expected = (time) => BARS[Math.floor((time - 0.25) / bar) % BARS.length];
    const hits = beats.filter((b) => {
      const [, root, quality] = expected(b.time);
      return b.chord?.isClear && b.chord.root === root && b.chord.quality === quality;
    });
    expect(beats.length).toBeGreaterThanOrEqual(20);
    expect(hits.length / beats.length).toBeGreaterThan(0.8);
  });

  test('the key settles on C major', () => {
    expect(beats.at(-1).key).toMatchObject({ tonic: 0, mode: 'major' });
  });
});

describe('createHarmonyTracker edge cases', () => {
  test('silence gives no beats and no chord', () => {
    const events = feed(createHarmonyTracker({ sampleRate: RATE }), new Float32Array(RATE * 6));
    expect(events.filter((e) => e.type === 'beat')).toEqual([]);
    expect(events.filter((e) => e.type === 'tick').every((e) => e.chord === null && e.key === null && e.bpm === null)).toBe(true);
  });

  test('a held chord without drums has a chord but no beat', () => {
    const events = feed(createHarmonyTracker({ sampleRate: RATE }), tones([57, 60, 64], 6, RATE));
    expect(events.filter((e) => e.type === 'beat')).toEqual([]);
    expect(events.filter((e) => e.type === 'tick').at(-1).chord).toMatchObject({ root: 9, quality: 'minor' });
  });

  test('a quiet, far-away input (about −50 dBFS) is levelled and still tracked', () => {
    const audio = addClicks(tones([60, 64, 67], 10, RATE, 0.001), beatTimes(120, 10, 0.25), RATE, { amplitude: 0.005 });
    const beats = feed(createHarmonyTracker({ sampleRate: RATE }), audio).filter((e) => e.type === 'beat');
    expect(beats.length).toBeGreaterThanOrEqual(10);
    expect(median(beats.map((b) => b.bpm))).toBeCloseTo(120, -1);
  });

  test('works at 44.1 kHz too, and reset forgets everything', () => {
    const rate = 44100;
    const tracker = createHarmonyTracker({ sampleRate: rate });
    const audio = addClicks(tones([60, 64, 67], 8, rate), beatTimes(100, 8, 0.1), rate);
    const beats = feed(tracker, audio).filter((e) => e.type === 'beat');
    expect(median(beats.map((b) => b.bpm))).toBeCloseTo(100, -1);
    tracker.reset();
    expect(feed(tracker, new Float32Array(rate)).filter((e) => e.type === 'beat')).toEqual([]);
  });
});

describe('applyHarmonyEvents', () => {
  const chord = { root: 9, quality: 'minor', isClear: true, label: 'A minor' };
  const key = { tonic: 0, mode: 'major', label: 'C major' };

  test('ticks update the readout; beats add coloured entries', () => {
    const state = applyHarmonyEvents(initialHarmony, [
      { type: 'tick', time: 1, key, bpm: 120, chord },
      { type: 'beat', time: 1.2, key, bpm: 120, chord },
    ]);
    expect(state).toMatchObject({ key, bpm: 120, chord, count: 1 });
    expect(state.beats).toEqual([{ id: 1, time: 1.2, chord, key, bpm: 120, color: harmonyColor(9, 'minor'), isChange: false }]);
  });

  test('keeps only the last beats and never mutates the previous state', () => {
    const many = Array.from({ length: BEAT_HISTORY + 5 }, (_, i) => ({ type: 'beat', time: i, key, bpm: 120, chord }));
    const state = applyHarmonyEvents(initialHarmony, many);
    expect(state.beats).toHaveLength(BEAT_HISTORY);
    expect(state.beats.at(-1).id).toBe(BEAT_HISTORY + 5);
    expect(initialHarmony.beats).toEqual([]);
  });
});
