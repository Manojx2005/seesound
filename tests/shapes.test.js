import { describe, expect, test } from 'vitest';
import { MUTED, chordPitchClasses, guitarShape, pianoKeys, soundingNotes } from '../src/learn/shapes.js';

const ROOTS = Array.from({ length: 12 }, (_, i) => i);
const CHORDS = ROOTS.flatMap((root) => [
  { root, quality: 'major' }, { root, quality: 'minor' }, { root, quality: 'minor', kind: 'dim' },
]);
const name = ({ root, quality, kind }) => `${['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][root]}${kind ?? (quality === 'minor' ? 'm' : '')}`;

describe('guitarShape', () => {
  test.each(CHORDS.map((c) => [name(c), c]))('%s sounds exactly its three notes, root lowest', (_, chord) => {
    const { frets } = guitarShape(chord);
    const notes = soundingNotes(frets);
    expect(new Set(notes.map((n) => n % 12))).toEqual(new Set(chordPitchClasses(chord)));
    expect(Math.min(...notes) % 12).toBe(chord.root);
    expect(notes.length).toBeGreaterThanOrEqual(4);
  });

  test.each(CHORDS.map((c) => [name(c), c]))('%s fits in the 4-fret window the diagram shows', (_, chord) => {
    const { frets, baseFret, span } = guitarShape(chord);
    frets.filter((f) => f > 0).forEach((f) => {
      expect(f).toBeGreaterThanOrEqual(baseFret);
      expect(f).toBeLessThan(baseFret + span);
    });
  });

  test('uses the open shapes beginners know', () => {
    expect(guitarShape({ root: 0, quality: 'major' }).frets).toEqual([MUTED, 3, 2, 0, 1, 0]);
    expect(guitarShape({ root: 9, quality: 'minor' }).frets).toEqual([MUTED, 0, 2, 2, 1, 0]);
    expect(guitarShape({ root: 7, quality: 'major' }).barre).toBeNull();
  });

  test('F is the first-fret barre chord', () => {
    expect(guitarShape({ root: 5, quality: 'major' })).toEqual({
      frets: [1, 3, 3, 2, 1, 1], baseFret: 1, span: 4, barre: { fret: 1, from: 0, to: 5 },
    });
  });

  test('a high barre shape starts the diagram at its own fret', () => {
    const shape = guitarShape({ root: 11, quality: 'minor' }); // Bm: A-shape at fret 2 is lower than E-shape at 7
    expect(shape.frets).toEqual([MUTED, 2, 4, 4, 3, 2]);
    expect(shape.baseFret).toBe(1);
    expect(guitarShape({ root: 1, quality: 'minor' }).frets).toEqual([MUTED, 4, 6, 6, 5, 4]); // C#m
    expect(guitarShape({ root: 1, quality: 'minor' }).baseFret).toBe(4);
  });

  test('no chord, no shape', () => {
    expect(guitarShape(null)).toBeNull();
  });
});

describe('pianoKeys', () => {
  test('root position from middle C upward', () => {
    expect(pianoKeys({ root: 0, quality: 'major' })).toEqual([60, 64, 67]);
    expect(pianoKeys({ root: 9, quality: 'minor' })).toEqual([69, 72, 76]);
    expect(pianoKeys({ root: 11, quality: 'minor', kind: 'dim' })).toEqual([71, 74, 77]);
    expect(pianoKeys(null)).toEqual([]);
  });
});
