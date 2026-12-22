import { describe, expect, it } from 'vitest';
import { CHORD_KEY, createChordKeyTracker, keyFromChords, rankKeys } from '../src/harmony/chordKey.js';

const M = (root) => ({ root, quality: 'major', seconds: 2 });
const m = (root) => ({ root, quality: 'minor', seconds: 2 });
const POP = [M(0), M(7), m(9), M(5)]; // C G Am F
const MINOR = [m(9), M(5), M(7), m(9), m(2), M(4), m(9)]; // Am F G Am Dm E Am
const up = (chords, steps) => chords.map((chord) => ({ ...chord, root: (chord.root + steps) % 12 }));

/** Feeds chords at the analysis rate (10 a second) and returns every key shown. */
function play(tracker, chords, from = 0) {
  let time = from;
  return chords.flatMap((chord) => Array.from({ length: Math.round(chord.seconds * 10) }, () => {
    time += 0.1;
    return tracker.push(chord, time);
  }));
}

describe('the key from the chords', () => {
  it('names a major and a minor song, in every transposition', () => {
    for (let steps = 0; steps < 12; steps += 1) {
      expect(keyFromChords(up([...POP, ...POP, M(0)], steps), { isWholeSong: true })).toMatchObject({ tonic: steps, mode: 'major' });
      expect(keyFromChords(up(MINOR, steps), { isWholeSong: true })).toMatchObject({ tonic: (9 + steps) % 12, mode: 'minor' });
    }
  });

  it('says nothing from too few chords or only two different ones', () => {
    expect(keyFromChords([])).toBeNull();
    expect(keyFromChords([M(0), M(7), m(9)])).toBeNull();
    expect(keyFromChords([M(0), M(7), M(0), M(7), M(0)])).toBeNull();
    expect(keyFromChords([M(0), M(0), M(7), M(7), m(9)])).toBeNull(); // repeats are one chord
  });

  it('gives all 24 keys a probability, likeliest first, without changing its input', () => {
    const chords = Object.freeze(POP.map(Object.freeze));
    const ranked = rankKeys(chords);
    expect(ranked).toHaveLength(24);
    expect(ranked.reduce((sum, { score }) => sum + score, 0)).toBeCloseTo(1, 9);
    expect(ranked.every((key, i) => !i || key.score <= ranked[i - 1].score)).toBe(true);
  });
});

describe('following the key live', () => {
  it('settles after a few chords and then does not flicker', () => {
    const shown = play(createChordKeyTracker(), [...POP, ...POP, ...POP, M(0)]);
    const labels = shown.map((key) => key?.label ?? null).filter((label, i, all) => !i || label !== all[i - 1]);
    expect(labels[0]).toBeNull();
    expect(labels.at(-1)).toBe('C major');
    expect(labels.length).toBeLessThanOrEqual(3);
  });

  it('ignores chords too short to be real', () => {
    const tracker = createChordKeyTracker();
    play(tracker, [...POP, M(0)].map((chord) => ({ ...chord, seconds: 0.2 })));
    expect(tracker.push(null, 5)).toBeNull();
  });

  it('follows a key change', () => {
    const tracker = createChordKeyTracker();
    play(tracker, [...POP, ...POP]);
    const moved = play(tracker, Array.from({ length: 7 }, () => up(POP, 2)).flat(), 100);
    expect(moved.at(-1)).toMatchObject({ tonic: 2, mode: 'major' });
  });

  it('keeps the key through a short pause and forgets it after a long one', () => {
    const tracker = createChordKeyTracker();
    play(tracker, [...POP, ...POP, M(0)]);
    expect(tracker.push(null, 100, true)).not.toBeNull();
    expect(tracker.push(null, 100 + CHORD_KEY.forgetSeconds / 2, true)).not.toBeNull();
    expect(tracker.push(null, 100 + CHORD_KEY.forgetSeconds, true)).toBeNull();
    expect(tracker.push(M(0), 110)).toBeNull(); // a new song starts from nothing
  });
});
