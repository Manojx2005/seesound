import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { SCRIABIN, beatColor, harmonyColor } from '../src/harmony/colors.js';

const mapping = JSON.parse(readFileSync(new URL('../data/mapping.json', import.meta.url), 'utf8'));
const HEX = /^#[0-9a-f]{6}$/;

describe('data/mapping.json', () => {
  test('has the four profiles, each with a unique id', () => {
    const ids = mapping.profiles.map((p) => p.id);
    expect(ids).toEqual(['scriabin', 'rimsky-korsakov', 'newton', 'itoh-rainbow']);
    expect(mapping.pitchClasses).toHaveLength(12);
  });

  test.each(mapping.profiles.map((p) => [p.id, p]))('%s: 12 valid colours, words and a source', (_, p) => {
    expect(p.palette).toHaveLength(12);
    p.palette.forEach((hex) => expect(hex).toMatch(HEX));
    expect(p.words).toHaveLength(12);
    expect(['measured', 'interpreted']).toContain(p.hexOrigin);
    expect(p.source.citation.length).toBeGreaterThan(20);
    expect(p.source.url).toMatch(/^https:\/\//);
    p.inferred.forEach((i) => {
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(12);
      expect(p.words[i]).toBeNull(); // only notes the source leaves out are filled in
    });
  });

  test('the Scriabin profile matches src/harmony/colors.js', () => {
    expect(mapping.profiles.find((p) => p.id === 'scriabin').palette).toEqual([...SCRIABIN]);
  });

  test('Itoh spelled colours agree with the palette for natural and sharp names', () => {
    const itoh = mapping.profiles.find((p) => p.id === 'itoh-rainbow');
    const sharpNames = ['do', 'do♯', 're', 're♯', 'mi', 'fa', 'fa♯', 'sol', 'sol♯', 'la', 'la♯', 'si'];
    sharpNames.forEach((name, i) => expect(itoh.spelled[name]).toBe(itoh.palette[i]));
    Object.values(itoh.spelled).forEach((hex) => expect(hex).toMatch(HEX));
  });

  test('every profile works with the existing colour functions', () => {
    mapping.profiles.forEach(({ palette }) => {
      expect(harmonyColor(9, 'minor', palette)).toMatch(HEX);
      expect(beatColor({ key: { tonic: 2, mode: 'major' } }, palette)).toBe(palette[2]);
    });
  });
});
