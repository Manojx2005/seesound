import { describe, expect, it } from 'vitest';
import { MUSIC_GATE, createMusicDetector, nextVerdict, windowShares } from '../src/ar/musicDetector.js';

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
