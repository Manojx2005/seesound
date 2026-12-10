import { describe, expect, test } from 'vitest';
import { rms } from '../src/audio/resample.js';
import { DEFAULT_LOUDNESS, fromDbfs, hasClippedChannel, mixToMono, normalizeLoudness, toDbfs } from '../src/audio/loudness.js';

const tone = (amplitude, n = 1600) => Float32Array.from({ length: n }, (_, i) => amplitude * Math.sin((2 * Math.PI * 440 * i) / 16000));

describe('dBFS conversion', () => {
  test('round-trips and treats silence as -Infinity', () => {
    expect(toDbfs(1)).toBe(0);
    expect(toDbfs(0.1)).toBeCloseTo(-20);
    expect(fromDbfs(-40)).toBeCloseTo(0.01);
    expect(toDbfs(0)).toBe(-Infinity);
  });
});

describe('mixToMono', () => {
  test('handles no channels and one channel (as a copy)', () => {
    expect(mixToMono([]).length).toBe(0);
    const only = new Float32Array([0.1, 0.2]);
    const out = mixToMono([only]);
    expect(Array.from(out)).toEqual([Math.fround(0.1), Math.fround(0.2)]);
    expect(out).not.toBe(only);
  });

  test('uses a dominant channel alone instead of halving it', () => {
    const mic = tone(0.2);
    const silent = new Float32Array(mic.length);
    expect(rms(mixToMono([mic, silent]))).toBeCloseTo(rms(mic));
    expect(rms(mixToMono([silent, mic]))).toBeCloseTo(rms(mic));
  });

  test('averages channels of similar level', () => {
    const left = new Float32Array([0.2, 0.4]);
    const right = new Float32Array([0.4, 0.2]);
    expect(Array.from(mixToMono([left, right])).map((v) => v.toFixed(3))).toEqual(['0.300', '0.300']);
  });
});

test('detects repeated full-scale samples in a single input before mixing', () => {
  const input = tone(.6);
  input[0] = 1;
  expect(hasClippedChannel([input])).toBe(false);
  input.fill(-1, 20, 40);
  expect(hasClippedChannel([input, tone(.6)])).toBe(true);
  expect(hasClippedChannel([mixToMono([input, tone(.3)])])).toBe(false);
});

describe('normalizeLoudness', () => {
  test('boosts a quiet signal to the target level', () => {
    const quiet = tone(0.01); // about -43 dBFS
    const { samples, gainDb } = normalizeLoudness(quiet);
    expect(toDbfs(rms(samples))).toBeCloseTo(DEFAULT_LOUDNESS.targetDbfs, 1);
    expect(gainDb).toBeGreaterThan(20);
  });

  test('caps the boost so near-silence is not blown up', () => {
    const { samples, gainDb } = normalizeLoudness(tone(0.0001)); // about -83 dBFS
    expect(gainDb).toBe(DEFAULT_LOUDNESS.maxGainDb);
    expect(toDbfs(rms(samples))).toBeLessThan(DEFAULT_LOUDNESS.targetDbfs);
  });

  test('turns loud input down and keeps samples within [-1, 1]', () => {
    const { samples, gainDb } = normalizeLoudness(new Float32Array([1, -1, 1, -1]), { targetDbfs: 6, maxGainDb: 36 });
    expect(gainDb).toBe(6);
    expect(Math.max(...samples)).toBe(1);
    expect(Math.min(...samples)).toBe(-1);
    expect(normalizeLoudness(tone(0.9)).gainDb).toBeLessThan(0);
  });

  test('leaves silence untouched and never mutates the input', () => {
    const silence = new Float32Array(8);
    expect(normalizeLoudness(silence)).toEqual({ samples: new Float32Array(8), gainDb: 0 });
    const input = tone(0.01);
    const copy = Float32Array.from(input);
    normalizeLoudness(input);
    expect(input).toEqual(copy);
  });
});
