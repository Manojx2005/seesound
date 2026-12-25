import { describe, expect, test } from 'vitest';
import { fft, hannWindow, magnitudeSpectrum, realMagnitudes } from '../src/audio/fft.js';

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

describe('magnitudes of a real signal', () => {
  const wave = (n, seed) => Float32Array.from({ length: n }, (_, i) => Math.sin(i * 0.31 * seed) + 0.4 * Math.cos(i * 1.7 + seed));

  test.each([4, 8, 64])('match a direct DFT of %i samples', (n) => {
    const magnitudes = realMagnitudes(wave(n, 1));
    expect(magnitudes).toHaveLength(n / 2 + 1);
    naiveDft(wave(n, 1)).slice(0, n / 2 + 1).forEach(([re, im], k) => expect(magnitudes[k]).toBeCloseTo(Math.hypot(re, im), 9));
  });

  test('put the window on first, and leave the frame as it was', () => {
    const frame = wave(32, 2);
    const window = hannWindow(32);
    expect(magnitudeSpectrum(frame, window)).toEqual(realMagnitudes(Float64Array.from(frame, (value, i) => value * window[i])));
    expect(frame).toEqual(wave(32, 2));
  });

  test('a result stays as it is when the next one is worked out', () => {
    const first = realMagnitudes(wave(64, 1));
    const kept = first.slice();
    realMagnitudes(wave(64, 5));
    expect(first).toEqual(kept);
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
