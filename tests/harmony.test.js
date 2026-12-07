import { describe, expect, test } from 'vitest';
import { hannWindow, magnitudeSpectrum } from '../src/audio/fft.js';
import { MIN_CHORD_SCORE, chordLabel, matchChord } from '../src/harmony/chords.js';
import { PITCH_NAMES, chromaFromSpectrum, chromaMap, normalizeChroma } from '../src/harmony/chroma.js';
import { SCRIABIN, beatColor, harmonyColor, hexToHsl } from '../src/harmony/colors.js';
import { MIN_KEY_SCORE, estimateKey } from '../src/harmony/key.js';
import { tones } from './fixtures/synth.js';

const RATE = 12000;
const SIZE = 4096;
const map = chromaMap(SIZE, RATE);
const chromaOf = (midiNotes) => normalizeChroma(chromaFromSpectrum(magnitudeSpectrum(tones(midiNotes, SIZE / RATE, RATE), hannWindow(SIZE)), map));
const argmax = (values) => values.indexOf(Math.max(...values));

/** A chroma vector with the given weight per pitch class (0 = C). */
const profile = (weights) => normalizeChroma(Float64Array.from({ length: 12 }, (_, pc) => weights[pc] ?? 0));

describe('chroma', () => {
  test('a single A4 (440 Hz) lands on pitch class A', () => {
    expect(PITCH_NAMES[argmax([...chromaOf([69])])]).toBe('A');
  });

  test('a C major triad puts most energy on C, E and G', () => {
    const chroma = chromaOf([60, 64, 67]);
    const triad = chroma[0] + chroma[4] + chroma[7];
    expect(triad).toBeGreaterThan(0.75);
  });

  test('normalising sums to 1, and silence stays all zeros', () => {
    expect(normalizeChroma(Float64Array.of(1, 3, ...new Array(10).fill(0))).reduce((a, b) => a + b)).toBeCloseTo(1);
    expect([...normalizeChroma(new Float64Array(12))]).toEqual(new Array(12).fill(0));
  });
});

describe('matchChord', () => {
  test.each([
    [[60, 64, 67], 0, 'major', 'C major'],
    [[57, 60, 64], 9, 'minor', 'A minor'],
    [[65, 69, 72], 5, 'major', 'F major'],
    [[62, 65, 69], 2, 'minor', 'D minor'],
    [[66, 70, 73], 6, 'major', 'F♯ major'],
  ])('recognises %j as %s %s', (notes, root, quality, label) => {
    const chord = matchChord(chromaOf(notes));
    expect(chord).toMatchObject({ root, quality, isClear: true });
    expect(chordLabel(chord)).toBe(label);
  });

  test('flat, chord-less sound is not called clear, and silence is no chord', () => {
    expect(matchChord(profile(new Array(12).fill(1))).isClear).toBe(false);
    expect(matchChord(new Float64Array(12))).toBeNull();
    expect(MIN_CHORD_SCORE).toBeGreaterThan(0.5);
  });
});

describe('estimateKey', () => {
  // Scale notes, with tonic and fifth emphasised the way melodies and bass lines do.
  const C_MAJOR = { 0: 5, 2: 2, 4: 3, 5: 2, 7: 4, 9: 2, 11: 1.5 };
  const A_MINOR = { 9: 5, 11: 2, 0: 3, 2: 2, 4: 4, 5: 2, 7: 1, 8: 1.5 };

  test('finds C major and A minor from scale profiles', () => {
    expect(estimateKey(profile(C_MAJOR))).toMatchObject({ tonic: 0, mode: 'major', label: 'C major' });
    expect(estimateKey(profile(A_MINOR))).toMatchObject({ tonic: 9, mode: 'minor', label: 'A minor' });
  });

  test('is transposition-aware: the same major profile a fifth up is G major', () => {
    const shifted = Object.fromEntries(Object.entries(C_MAJOR).map(([pc, w]) => [(Number(pc) + 7) % 12, w]));
    expect(estimateKey(profile(shifted)).label).toBe('G major');
  });

  test('gives no key for silence or a flat spectrum', () => {
    expect(estimateKey(new Float64Array(12))).toBeNull();
    expect(estimateKey(profile(new Array(12).fill(1)))).toBeNull();
    expect(MIN_KEY_SCORE).toBeGreaterThan(0);
  });
});

describe('colours', () => {
  test('major uses the palette colour of its root; minor is a darker, greyer shade of the same hue', () => {
    expect(harmonyColor(0, 'major')).toBe(SCRIABIN[0]);
    const major = hexToHsl(harmonyColor(9, 'major'));
    const minor = hexToHsl(harmonyColor(9, 'minor'));
    expect(minor.h).toBeCloseTo(major.h, 0);
    expect(minor.l).toBeLessThan(major.l);
    expect(minor.s).toBeLessThan(major.s);
  });

  test('every pitch class has its own colour', () => {
    expect(new Set(SCRIABIN).size).toBe(12);
  });

  test('a beat takes its chord colour, falls back to the key, else none', () => {
    const chord = { root: 9, quality: 'minor', isClear: true };
    const key = { tonic: 0, mode: 'major' };
    expect(beatColor({ chord, key })).toBe(harmonyColor(9, 'minor'));
    expect(beatColor({ chord: { ...chord, isClear: false }, key })).toBe(harmonyColor(0, 'major'));
    expect(beatColor({ chord: null, key: null })).toBeNull();
  });
});
