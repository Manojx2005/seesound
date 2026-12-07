import { describe, expect, test } from 'vitest';
import { resample, rms } from '../src/audio/resample.js';
import { createRingBuffer } from '../src/audio/ringBuffer.js';

describe('resample', () => {
  test('returns a copy when rates match', () => {
    const input = new Float32Array([1, 2, 3]);
    const out = resample(input, 16000, 16000);
    expect(Array.from(out)).toEqual([1, 2, 3]);
    expect(out).not.toBe(input);
  });

  test('downsampling by 3 averages each group of 3', () => {
    const input = new Float32Array([1, 2, 3, 4, 5, 6]);
    expect(Array.from(resample(input, 48000, 16000))).toEqual([2, 5]);
  });

  test('downsampling 44.1 kHz gives the right length', () => {
    const oneSecond = new Float32Array(44100).fill(0.5);
    const out = resample(oneSecond, 44100, 16000);
    expect(out.length).toBe(16000);
    expect(out.every((v) => Math.abs(v - 0.5) < 1e-6)).toBe(true);
  });

  test('upsampling interpolates linearly', () => {
    const out = resample(new Float32Array([0, 1]), 8000, 16000);
    expect(Array.from(out)).toEqual([0, 0.5, 1, 1]);
  });

  test('rejects invalid rates', () => {
    expect(() => resample(new Float32Array(4), 0, 16000)).toThrow(RangeError);
    expect(() => resample(new Float32Array(4), 16000, -1)).toThrow(RangeError);
  });
});

describe('rms', () => {
  test('is 0 for empty input and |a| for a constant signal', () => {
    expect(rms(new Float32Array())).toBe(0);
    expect(rms(new Float32Array([-0.5, 0.5, -0.5]))).toBeCloseTo(0.5);
  });
});

describe('createRingBuffer', () => {
  test('rejects a bad capacity', () => {
    expect(() => createRingBuffer(0)).toThrow(RangeError);
    expect(() => createRingBuffer(2.5)).toThrow(RangeError);
  });

  test('returns samples oldest first, before and after wrapping', () => {
    const ring = createRingBuffer(4);
    ring.push(new Float32Array([1, 2, 3]));
    expect(Array.from(ring.latest())).toEqual([1, 2, 3]);
    ring.push(new Float32Array([4, 5]));
    expect(ring.size).toBe(4);
    expect(Array.from(ring.latest())).toEqual([2, 3, 4, 5]);
    expect(Array.from(ring.latest(2))).toEqual([4, 5]);
  });

  test('keeps only the tail of a chunk larger than capacity', () => {
    const ring = createRingBuffer(3);
    ring.push(new Float32Array([1, 2, 3, 4, 5]));
    expect(Array.from(ring.latest())).toEqual([3, 4, 5]);
  });

  test('latest returns a copy that later writes do not change', () => {
    const ring = createRingBuffer(2);
    ring.push(new Float32Array([1, 2]));
    const snapshot = ring.latest();
    ring.push(new Float32Array([9]));
    expect(Array.from(snapshot)).toEqual([1, 2]);
  });

  test('clear empties it', () => {
    const ring = createRingBuffer(2);
    ring.push(new Float32Array([1]));
    ring.clear();
    expect(ring.size).toBe(0);
    expect(ring.latest().length).toBe(0);
  });
});
