import { describe, expect, test } from 'vitest';
import { logCompress, spectralFlux } from '../src/rhythm/onset.js';
import { beatPhase, estimateTempo } from '../src/rhythm/tempo.js';
import { noise } from './fixtures/synth.js';
import { createHarmonyTracker } from '../src/harmony/tracker.js';
import { clicks } from '../src/sound/eval/synthetic.js';
import { feed } from './fixtures/synth.js';

const FRAME_RATE = 12000 / 256; // ≈ 46.9 onset frames per second

/** An onset envelope with a spike at every beat (bpm), first spike at `firstFrame`. */
function spikes(bpm, seconds, firstFrame = 5) {
  const envelope = new Array(Math.round(seconds * FRAME_RATE)).fill(0);
  const period = (60 / bpm) * FRAME_RATE;
  for (let t = firstFrame; t < envelope.length; t += period) envelope[Math.round(t)] = 1;
  return envelope;
}

describe('spectral flux', () => {
  test('counts only rising energy', () => {
    expect(spectralFlux(Float64Array.of(1, 1, 1), Float64Array.of(2, 1, 0))).toBeCloseTo(1 / 3);
    expect(spectralFlux(Float64Array.of(2, 2), Float64Array.of(1, 1))).toBe(0);
  });

  test('log compression keeps silence at 0 and grows slowly', () => {
    const out = logCompress(Float64Array.of(0, 1, 10));
    expect(out[0]).toBe(0);
    expect(out[2] / out[1]).toBeLessThan(2);
  });
});

describe('estimateTempo', () => {
  test.each([90, 120, 128, 150])('finds %i BPM from a steady pulse', (bpm) => {
    const tempo = estimateTempo(spikes(bpm, 8), FRAME_RATE);
    expect(tempo.bpm).toBeGreaterThan(bpm - 2);
    expect(tempo.bpm).toBeLessThan(bpm + 2);
  });

  test('prefers the tactus near 120 BPM over half time', () => {
    expect(Math.round(estimateTempo(spikes(110, 8), FRAME_RATE).bpm / 10)).toBe(11);
  });

  test('gives no tempo for silence or random noise', () => {
    expect(estimateTempo(new Array(375).fill(0), FRAME_RATE)).toBeNull();
    const random = noise(3);
    expect(estimateTempo(Array.from({ length: 375 }, () => Math.abs(random())), FRAME_RATE)).toBeNull();
  });

  test('chooses the 180 BPM pulse and reports its half-time alternative', () => {
    const result = estimateTempo(spikes(180, 8), FRAME_RATE);
    expect(result.bpm).toBeCloseTo(180, -1);
    expect(result.alternatives.some(({ bpm }) => Math.abs(bpm - 90) < 2)).toBe(true);
    expect(result.clarity).toBeGreaterThan(.65);
    expect(result.syncopation).toBeLessThan(.08);
  });

  test('picks the strong metrical level when every other onset is deliberately quiet', () => {
    let index = 0;
    const envelope = spikes(160, 8).map((value) => value ? (index++ % 2 ? .25 : 1) : 0);
    const result = estimateTempo(envelope, FRAME_RATE);
    expect(result.bpm).toBeCloseTo(80, -1);
    expect(result.alternatives.some(({ bpm }) => Math.abs(bpm - 160) < 2)).toBe(true);
  });

  test('reports more off-grid onset energy for a syncopated pulse', () => {
    const straight = spikes(120, 8);
    const period = FRAME_RATE / 2;
    const offbeat = straight.map((value, frame) => {
      const next = frame + Math.round(period / 3);
      return value + (straight[next] && Math.floor(frame / period) % 3 !== 1 ? .35 : 0);
    });
    const a = estimateTempo(straight, FRAME_RATE);
    const b = estimateTempo(offbeat, FRAME_RATE);
    expect(b.bpm).toBeCloseTo(120, -1);
    expect(b.syncopation).toBeGreaterThan(a.syncopation + .1);
  });
});

describe('beatPhase', () => {
  test('returns the frame of the most recent beat', () => {
    const envelope = spikes(120, 8, 7);
    const period = (60 / 120) * FRAME_RATE;
    const last = beatPhase(envelope, period);
    expect(envelope[last]).toBe(1);
    expect(envelope.length - 1 - last).toBeLessThan(period);
  });
});

test('tracks 180 BPM in capture chunks and publishes measured beat strength', () => {
  const events = feed(createHarmonyTracker({ sampleRate: 48000 }), clicks(180, 8, 48000));
  expect(events.filter((event) => event.type === 'tick').at(-1).bpm).toBeCloseTo(180, -1);
  const strengths = events.filter((event) => event.type === 'beat-strength');
  expect(strengths.length).toBeGreaterThan(10);
  expect(strengths.every(({ strength }) => strength >= 0 && strength <= 1)).toBe(true);
});
