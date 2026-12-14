import { describe, expect, it } from 'vitest';
import { SCRIABIN } from '../src/harmony/colors.js';
import { beamsFor, chordVoicing, gelColor, hazeFor, mixHex, staffStep } from '../src/visual/stageLight.js';

describe('stage light colours', () => {
  it('mixes colours', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('#ff0000', '#ffffff', 0)).toBe('#ff0000');
  });

  it('softens the palette like a gel and lightens higher notes', () => {
    const low = gelColor(0, 3);
    const mid = gelColor(0, 4);
    const high = gelColor(0, 6);
    expect(mid).toBe(mixHex(SCRIABIN[0], '#ffffff', 0.35));
    const brightness = (hex) => [1, 3, 5].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0);
    expect(brightness(low)).toBeLessThan(brightness(mid));
    expect(brightness(mid)).toBeLessThan(brightness(high));
    expect(gelColor(0, 20)).toBe(mixHex(SCRIABIN[0], '#ffffff', 0.85));
  });
});

describe('chordVoicing', () => {
  it('keeps root-position triads inside the treble staff', () => {
    expect(chordVoicing({ root: 9, quality: 'minor' }).map((n) => n.name)).toEqual(['A4', 'C5', 'E5']);
    expect(chordVoicing({ root: 0, quality: 'major' }).map((n) => n.name)).toEqual(['C5', 'E5', 'G5']);
    expect(chordVoicing({ root: 7, quality: 'major' }).map((n) => n.name)).toEqual(['G4', 'B4', 'D5']);
  });

  it('spells accidentals on their letter', () => {
    const [root, third] = chordVoicing({ root: 6, quality: 'major' });
    expect(root).toMatchObject({ letter: 'F', accidental: '♯', octave: 4 });
    expect(third).toMatchObject({ letter: 'B', accidental: '♭', octave: 4 });
    expect(chordVoicing(null)).toEqual([]);
  });

  it('counts staff steps from the middle line', () => {
    expect(staffStep({ letter: 'B', octave: 4 })).toBe(0);
    expect(staffStep({ letter: 'E', octave: 5 })).toBe(3);
    expect(staffStep({ letter: 'F', octave: 4 })).toBe(-3);
  });
});

describe('beams and haze', () => {
  it('gives every chord note its own beam, in its colour, across the stage', () => {
    const beams = beamsFor({ root: 0, quality: 'major' });
    expect(beams.map((b) => b.letter)).toEqual(['C', 'E', 'G']);
    expect(beams[0].color).toBe(gelColor(0, 4));
    expect(beams[0].lamp).toBeLessThan(beams[2].lamp);
    expect(beams[0].points).toMatch(/^[\d.]+,4 [\d.-]+,86 [\d.]+,86$/);
    expect(beams.every((b) => b.opacity >= 0.4 && b.opacity <= 0.85)).toBe(true);
    expect(beamsFor(null)).toEqual([]);
  });

  it('puts a cloud of fog in each beam', () => {
    const beams = beamsFor({ root: 9, quality: 'minor' });
    const haze = hazeFor(beams);
    expect(haze).toHaveLength(3);
    expect(haze.map((c) => c.color)).toEqual(beams.map((b) => b.color));
    expect(hazeFor([{ color: '#ffffff' }])[0].x).toBe(42);
  });
});
