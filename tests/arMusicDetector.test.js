import { describe, expect, it } from 'vitest';
import { MACHINE, MUSIC_GATE, createMusicDetector, isMachine, nextVerdict, windowShares } from '../src/ar/musicDetector.js';

const C = { root: 0, quality: 'major', isClear: true };
const G = { root: 7, quality: 'major', isClear: true };
const MUDDY = { root: 2, quality: 'minor', isClear: false };

/** Feeds ten chord events a second, each picked by `pick(i)`, and returns the verdict after each. */
function feed(detector, seconds, pick, start = 0) {
  const verdicts = [];
  for (let i = 0; i < seconds * 10; i += 1) verdicts.push(detector.push({ type: 'chord', time: start + i / 10, chord: pick(i) }));
  return verdicts;
}

describe('music detector', () => {
  it('measures how much of a window is clear and how much one chord holds', () => {
    expect(windowShares([])).toEqual({ clear: 0, hold: 0 });
    expect(windowShares([{ id: 'a' }, { id: 'a' }, { id: 'b' }, { id: null }])).toEqual({ clear: 0.75, hold: 0.5 });
    expect(windowShares([{ id: null }])).toEqual({ clear: 0, hold: 0 });
  });

  it('turns on only above the on thresholds and off only below the off thresholds', () => {
    expect(nextVerdict(false, { clear: 0.6, hold: 0.4 })).toBe(true);
    expect(nextVerdict(false, { clear: 0.6, hold: 0.2 })).toBe(false);
    expect(nextVerdict(true, { clear: 0.4, hold: 0.2 })).toBe(true); // between: stays on
    expect(nextVerdict(true, { clear: 0.3, hold: 0.4 })).toBe(false);
    expect(MUSIC_GATE.on.clear).toBeGreaterThan(MUSIC_GATE.off.clear);
  });

  it('recognises held chords as music after the window fills, and lets go when they stop', () => {
    const detector = createMusicDetector();
    const on = feed(detector, 4, (i) => (Math.floor(i / 20) % 2 ? G : C));
    expect(on[10]).toBe(false); // 1 s in: too early to say
    expect(on.at(-1)).toBe(true);
    expect(detector.isMusic).toBe(true);
    const off = feed(detector, 4, () => null, 4);
    expect(off.at(-1)).toBe(false);
  });

  it('never calls noise or speech music: unclear frames, or clear ones that keep changing', () => {
    const noise = createMusicDetector();
    expect(feed(noise, 6, (i) => (i % 5 === 0 ? C : MUDDY)).some(Boolean)).toBe(false);
    const speech = createMusicDetector();
    const pitches = [0, 4, 7, 2, 9, 5, 11, 3, 8, 1];
    expect(feed(speech, 6, (i) => (i % 2 ? { root: pitches[i % 10], quality: 'major', isClear: true } : null)).some(Boolean)).toBe(false);
  });

  describe('steady machines', () => {
    const FS = { root: 6, quality: 'major', isClear: true };
    /** Like feed, with the loudness of each tenth of a second (0 = -20 dB) and the tempo. */
    const listen = (detector, seconds, pick, { start = 0, db = () => 0, bpm = null } = {}) => {
      const verdicts = [];
      for (let i = 0; i < seconds * 10; i += 1) {
        detector.hear(new Float32Array(64).fill(10 ** ((db(i) - 20) / 20)));
        if (i % 5 === 0) detector.push({ type: 'tick', time: start + i / 10, bpm });
        verdicts.push(detector.push({ type: 'chord', time: start + i / 10, chord: pick(i) }));
      }
      return verdicts;
    };

    it('stays dark for a hum on one chord, or flipping between two neighbours', () => {
      expect(listen(createMusicDetector(), 20, () => C).some(Boolean)).toBe(false);
      expect(listen(createMusicDetector(), 20, (i) => (i % 7 < 3 ? FS : G)).some(Boolean)).toBe(false);
    });

    it('keeps a one-chord song: its loudness moves, or it has a pulse', () => {
      expect(listen(createMusicDetector(), 20, () => C, { db: (i) => (i % 10) / 2 }).at(-1)).toBe(true);
      expect(listen(createMusicDetector(), 20, () => C, { bpm: 90 }).at(-1)).toBe(true);
    });

    it('lets music start over a hum, and puts out a machine switched on in silence', () => {
      const detector = createMusicDetector();
      listen(detector, 10, () => C);
      expect(listen(detector, 5, (i) => (i < 25 ? FS : C), { start: 10, bpm: 90 }).at(-1)).toBe(true);
      const late = createMusicDetector();
      listen(late, 5, () => null, { db: () => -60 });
      expect(listen(late, 12, () => C, { start: 5 }).at(-1)).toBe(false);
    });

    it('does not cut music off in one still moment', () => {
      const detector = createMusicDetector();
      listen(detector, 4, () => C, { db: (i) => (i % 10) / 2 });
      expect(listen(detector, 3, () => C, { start: 4 }).every(Boolean)).toBe(true);
    });

    it('never guesses without the loudness', () => {
      expect(isMachine([])).toBe(false);
      expect(isMachine([{ root: 0, level: null, hasTempo: false }])).toBe(false);
      expect(isMachine([{ root: 0, level: -20, hasTempo: false }])).toBe(true);
      expect(isMachine([{ root: 0, level: -20, hasTempo: true }])).toBe(false);
      expect(MACHINE.windowSeconds).toBeGreaterThan(MUSIC_GATE.windowSeconds);
    });
  });

  it('ignores other events and resets', () => {
    const detector = createMusicDetector();
    expect(detector.push({ type: 'beat', time: 1 })).toBe(false);
    expect(detector.push(null)).toBe(false);
    feed(detector, 4, () => C);
    expect(detector.isMusic).toBe(true);
    detector.reset();
    expect(detector.isMusic).toBe(false);
    expect(detector.shares()).toEqual({ clear: 0, hold: 0 });
  });
});
