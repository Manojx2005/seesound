import { describe, expect, test } from 'vitest';
import {
  MAEST_CONFIG, fft, hannWindow, hzToMel, maestFeatures, melFilterBank, melToHz,
} from '../src/maest/features.js';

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

describe('Slaney mel scale', () => {
  test('is linear below 1 kHz and round-trips', () => {
    expect(hzToMel(500)).toBeCloseTo(7.5);
    expect(hzToMel(1000)).toBeCloseTo(15);
    for (const hz of [0, 300, 1000, 2500, 8000]) expect(melToHz(hzToMel(hz))).toBeCloseTo(hz, 6);
  });
});

describe('melFilterBank', () => {
  const filters = melFilterBank(257, 96, 0, 8000, 16000);

  test('has one non-negative triangle per band, centred in increasing order', () => {
    expect(filters).toHaveLength(96);
    const peaks = filters.map((f) => f.indexOf(Math.max(...f)));
    expect(filters.every((f) => f.every((v) => v >= 0))).toBe(true);
    for (let m = 1; m < 96; m += 1) expect(peaks[m]).toBeGreaterThanOrEqual(peaks[m - 1]);
  });

  test('uses Slaney area normalisation (wider bands are lower)', () => {
    const height = (f) => Math.max(...f);
    expect(height(filters[90])).toBeLessThan(height(filters[10]));
  });
});

describe('maestFeatures', () => {
  const { maxFrames, numMelBins, mean, std } = MAEST_CONFIG;

  test('outputs 1876 × 96 values; silence and padding equal the normalised zero', () => {
    const out = maestFeatures(new Float32Array(16000));
    expect(out).toHaveLength(maxFrames * numMelBins);
    const zero = (0 - mean) / (2 * std);
    expect(out[0]).toBeCloseTo(zero, 6);
    expect(out[out.length - 1]).toBeCloseTo(zero, 6);
  });

  test('a 1 kHz tone lights up the mel band around 1 kHz', () => {
    const tone = Float32Array.from({ length: 16000 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 1000 * i) / 16000));
    const out = maestFeatures(tone);
    const frame = 20;
    const row = Array.from(out.subarray(frame * numMelBins, (frame + 1) * numMelBins));
    const loudest = row.indexOf(Math.max(...row));
    const bandCentres = melFilterBank(257, 96, 0, 8000, 16000).map((f) => (f.indexOf(Math.max(...f)) * 8000) / 256);
    expect(Math.abs(bandCentres[loudest] - 1000)).toBeLessThan(120);
  });

  test('frames beyond the audio are padding, and long audio is truncated to 30 s', () => {
    const oneSecond = maestFeatures(new Float32Array(16000).fill(0.1));
    const framesOfAudio = 1 + Math.floor(16000 / 256);
    const zero = (0 - mean) / (2 * std);
    expect(oneSecond[(framesOfAudio + 5) * numMelBins]).toBeCloseTo(zero, 6);
    expect(maestFeatures(new Float32Array(16000 * 40))).toHaveLength(maxFrames * numMelBins);
  });
});
