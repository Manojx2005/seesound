import { describe, expect, it } from 'vitest';
import { degreeSemitones, parseHarte, vocabularyQuality } from '../src/sound/harmony/harte.js';

describe('Harte chord labels', () => {
  it('reads a bare root as a major triad', () => {
    expect(parseHarte('A')).toEqual({ root: 9, quality: 'major', bass: 9, intervals: [0, 4, 7] });
  });

  it('maps shorthands to the live vocabulary', () => {
    const cases = {
      'D:min': 'minor', 'E:7': '7', 'F:maj7': 'maj7', 'G:min7': 'm7', 'B:dim': 'dim', 'B:hdim7': 'dim',
      'C:dim7': 'dim', 'C:aug': 'aug', 'C:sus4': 'sus4', 'C:sus2': 'sus2', 'C:maj6': 'major', 'C:9': '7',
      'C:min9': 'm7', 'C:minmaj7': 'minor', 'C:5': '5', 'C:13': '7',
    };
    for (const [label, quality] of Object.entries(cases)) expect(parseHarte(label)?.quality, label).toBe(quality);
  });

  it('applies added and omitted degrees', () => {
    expect(parseHarte('C:maj(*3)')).toMatchObject({ quality: '5', intervals: [0, 7] });
    expect(parseHarte('C:(1,5)')).toMatchObject({ quality: '5' });
    expect(parseHarte('C:sus4(b7)')).toMatchObject({ quality: 'sus4', intervals: [0, 5, 7, 10] });
    expect(parseHarte('C:min(*b3)')).toMatchObject({ quality: '5' });
    expect(parseHarte('C:(1)')).toMatchObject({ quality: null, intervals: [0] });
  });

  it('reads the bass degree as a pitch class', () => {
    expect(parseHarte('E:7/3')).toMatchObject({ root: 4, bass: 8 });
    expect(parseHarte('Bb:maj/5')).toMatchObject({ root: 10, bass: 5 });
    expect(parseHarte('C#:min/b3')).toMatchObject({ root: 1, bass: 4 });
  });

  it('returns null for no-chord and malformed labels', () => {
    for (const label of ['N', 'X', '', 'H:maj', 'C:weird', 'C:maj/q', null, undefined]) expect(parseHarte(label)).toBeNull();
  });

  it('reads degrees with accidentals', () => {
    expect(degreeSemitones('b7')).toBe(10);
    expect(degreeSemitones('#9')).toBe(15);
    expect(degreeSemitones('bb7')).toBe(9);
    expect(degreeSemitones('8')).toBeNull();
  });

  it('classifies pitch-class sets', () => {
    expect(vocabularyQuality(new Set([0, 4, 8]))).toBe('aug');
    expect(vocabularyQuality(new Set([0, 4, 7, 8]))).toBe('major');
    expect(vocabularyQuality(new Set([0]))).toBeNull();
  });
});
