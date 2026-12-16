import { describe, expect, test } from 'vitest';
import { align, alignmentScores, bestMatch, detectedSpans, harmonicMean, sheetTriad } from '../eval/real_chords.mjs';

const T = (root, quality = 'major', kind) => ({ root, quality, ...(kind ? { kind } : {}) });
const spansOf = (chords, seconds = 2) => chords.map((chord) => ({ chord, seconds }));

describe('sheetTriad', () => {
  test('reads chord-sheet symbols as the triads the app shows', () => {
    expect(sheetTriad('Em7')).toEqual(T(4, 'minor'));
    expect(sheetTriad('F#dim')).toEqual(T(6, 'minor', 'dim'));
    expect(sheetTriad('D/F#')).toEqual(T(2));
    expect(sheetTriad('Cmaj7')).toEqual(T(0));
    expect(sheetTriad('A#')).toEqual(T(10));
    expect(sheetTriad('N.C.')).toBeNull();
    expect(sheetTriad('Asus4')).toBeNull();
  });
});

test('the chord score cannot be gamed by one of its halves', () => {
  expect(harmonicMean(0.9, 0.3)).toBeCloseTo(0.45);
  expect(harmonicMean(0.64, 0.72)).toBeCloseTo(0.678, 3);
  expect(harmonicMean(0, 0)).toBe(0);
});

describe('align and bestMatch', () => {
  test('identical sequences match fully', () => {
    const chords = [T(4, 'minor'), T(0), T(11), T(4, 'minor')];
    const { pairs } = align(spansOf(chords), chords);
    expect(alignmentScores(spansOf(chords), chords, pairs)).toMatchObject({ timeMatched: 1, sheetFound: 1 });
  });

  test('long sequences with many gaps finish (decimal scores used to loop forever)', () => {
    const sheet = Array.from({ length: 300 }, (_, i) => T(i % 12, i % 3 ? 'major' : 'minor'));
    const spans = spansOf(Array.from({ length: 280 }, (_, i) => T((i * 5) % 12)));
    const { pairs } = align(spans, sheet);
    expect(pairs.filter(([si]) => si !== null)).toHaveLength(280);
    expect(pairs.filter(([, ri]) => ri !== null)).toHaveLength(300);
  });

  test('finds the key the sheet is written in', () => {
    const played = [T(9, 'minor'), T(5), T(0), T(7)]; // Am F C G
    const sheetInEm = [T(4, 'minor'), T(0), T(7), T(2)]; // written five semitones lower
    expect(bestMatch(spansOf(played), sheetInEm)).toMatchObject({ shift: 5, timeMatched: 1 });
  });

  test('merges repeated detections into one span', () => {
    const spans = detectedSpans([{ start: 0, end: 1, root: 0, quality: 'major' }, { start: 1, end: 3, root: 0, quality: 'major' }]);
    expect(spans).toEqual([{ chord: T(0), seconds: 3, start: 0 }]);
  });
});
