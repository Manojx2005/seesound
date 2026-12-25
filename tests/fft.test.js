import { describe, expect, test } from 'vitest';
import { fft, hannWindow } from '../src/audio/fft.js';

function naiveDft(signal) {
  const n = signal.length;
  return Array.from({ length: n }, (_, k) => {
    let re = 0;
    let im = 0;
    for (let t = 0; t < n; t += 1) {
      re += signal[t] * Math.cos((-2 * Math.PI * k * t) / n);
      im += signal[t] * Math.sin((-2 * Math.PI * k * t) / n);
    }
    return [re, im];
  });
}

describe('fft', () => {
  test('matches a direct DFT', () => {
    const signal = Array.from({ length: 16 }, (_, i) => Math.sin(i * 0.7) + 0.3 * Math.cos(i * 2.1));
    const re = Float64Array.from(signal);
    const im = new Float64Array(16);
    fft(re, im);
    naiveDft(signal).forEach(([r, i], k) => {
      expect(re[k]).toBeCloseTo(r, 9);
      expect(im[k]).toBeCloseTo(i, 9);
    });
  });

  test('rejects sizes that are not a power of two', () => {
    expect(() => fft(new Float64Array(6), new Float64Array(6))).toThrow(RangeError);
  });
});

describe('hannWindow', () => {
  test('is periodic: starts at 0 and peaks at the middle', () => {
    const w = hannWindow(8);
    expect(w[0]).toBe(0);
    expect(w[4]).toBeCloseTo(1);
    expect(w[7]).toBeCloseTo(w[1]);
  });
});
