import { expect, test } from 'vitest';
import { createPlayThrough } from '../src/score/playThrough.js';

const FRAME = 0.0427; // seconds
const FRAMES = [8, 3, 3, 3, 3, 3, 3, 3, 3, 8]; // of each note: the quick ones never stand still long enough to be sure of their pitch
const MIDIS = [60, 64, 67, 65, 62, 64, 60, 67, 65, 62];
const SOFT = [3, 4, 7, 8];

const peaksOf = (midi, amplitude) => [[0, 1], [12, 0.9], [19.02, 0.5]].map(([above, level]) => ({ pitch: midi + above, level, amplitude: amplitude * level }));

/** Marks the tune with some notes at another loudness, or missing (0). */
function missedWith(loudness) {
  const run = createPlayThrough(MIDIS.map((midi) => ({ notes: [{ midi }] })));
  let time = 0;
  MIDIS.forEach((midi, i) => {
    const attackAt = time;
    for (let k = 0; k < FRAMES[i]; k += 1, time += FRAME) {
      const amplitude = SOFT.includes(i) ? 100 * loudness : 100;
      run.hear({ time, attackAt, peaks: amplitude ? peaksOf(midi, amplitude) : [] });
    }
  });
  run.finish();
  return run.get().missed;
}

test('quick soft notes between loud ones count, as real players vary their loudness', () => {
  expect(missedWith(1)).toEqual([]);
  expect(missedWith(0.25)).toEqual([]);
});

test('notes that were not played still do not', () => {
  expect(missedWith(0)).toEqual(expect.arrayContaining(SOFT));
});
