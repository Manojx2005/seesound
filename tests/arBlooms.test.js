import { describe, expect, it } from 'vitest';
import { BLOOM_MS, createBlooms } from '../src/ar/blooms.js';
import { MAX_BLOOMS } from '../src/ar/fxShader.js';
import { noteFromMidi } from '../src/ar/melody.js';

const alive = ({ colors }) => Array.from({ length: MAX_BLOOMS }, (_, i) => colors[i * 4 + 3]).filter((a) => a > 0).length;
const light = (colors, i) => colors[i * 4] + colors[i * 4 + 1] + colors[i * 4 + 2];

describe('melody forms', () => {
  it('opens one form for each new note, none while it is held, and lets it fade away', () => {
    const blooms = createBlooms();
    expect(alive(blooms.see(null, 0))).toBe(0);
    expect(alive(blooms.see(noteFromMidi(69), 100))).toBe(1);
    expect(alive(blooms.see(noteFromMidi(69), 400))).toBe(1);
    expect(alive(blooms.see(noteFromMidi(72), 500))).toBe(2);
    blooms.see(null, 600);
    expect(alive(blooms.see(noteFromMidi(72), 700))).toBe(3); // the same note, sung again
    expect(blooms.see(null, 100 + BLOOM_MS / 2).places[2]).toBeCloseTo(0.5);
    expect(alive(blooms.see(null, 700 + BLOOM_MS))).toBe(0);
  });

  it('puts higher notes higher in the view, smaller and lighter', () => {
    const { places, colors } = (() => { const b = createBlooms(); b.see(noteFromMidi(57), 0); return b.see(noteFromMidi(81), 10); })();
    expect(places[5]).toBeLessThan(places[1]);
    expect(places[7]).toBeLessThan(places[3]);
    expect(light(colors, 1)).toBeGreaterThan(light(colors, 0));
  });

  it('never needs more than its slots, and keeps the forms apart and inside the view', () => {
    const blooms = createBlooms();
    let seen;
    for (let i = 0; i < 20; i += 1) seen = blooms.see(noteFromMidi(55 + i), i * 50);
    expect(alive(seen)).toBe(MAX_BLOOMS);
    const xs = Array.from({ length: MAX_BLOOMS }, (_, i) => seen.places[i * 4]).sort((a, b) => a - b);
    expect(xs[0]).toBeGreaterThanOrEqual(0.12);
    expect(xs.at(-1)).toBeLessThanOrEqual(0.88);
    xs.slice(1).forEach((x, i) => expect(x - xs[i]).toBeGreaterThan(0.05));
  });
});
