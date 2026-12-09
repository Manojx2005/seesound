import { describe, expect, it } from 'vitest';
import { buildAnalysisFrame } from '../src/sound/frame.js';
import { createLensEngine } from '../src/sound/lensEngine.js';
import { isLensFrame } from '../src/sound/lensFrame.js';
import { PARAMETERS } from '../src/sound/registry.js';
import { AST_HEADS, pickAstHeads } from '../src/sound/extractors/semantic.js';
import { tone, additive, clicks, seededNoise } from '../src/sound/eval/synthetic.js';
import { harmonicity, periodicity } from '../src/sound/extractors/timbre.js';
import { DEGRADATIONS } from '../src/sound/eval/degrade.js';
import labels from './fixtures/audioset-labels.json';
import { noise } from './fixtures/synth.js';

const rate = 48000;
function analyse(samples, sampleRate = rate, chunkSize = 2048) {
  const engine = createLensEngine({ sampleRate });
  const frames = [];
  for (let i = 0; i < samples.length; i += chunkSize) {
    frames.push(...engine.push(samples.subarray(i, i + chunkSize)));
  }
  return frames;
}
const raw = (frame, id) => frame.params[id].raw;

describe('sound lens DSP', () => {
  it('builds a shared spectrum, bands and normalised chroma without changing input', () => {
    const signal = tone(440, 2048 / rate, rate);
    const copy = signal.slice();
    const frame = buildAnalysisFrame(signal, rate);
    expect(frame.spectrum).toHaveLength(1025);
    expect(frame.bands.mel).toHaveLength(24);
    expect(frame.bands.bark).toHaveLength(24);
    expect(frame.chroma[9]).toBeGreaterThan(0.98);
    expect(signal).toEqual(copy);
  });

  it.each([32000, 44100, 48000, 96000])('measures RMS and mono BS.1770 calibration at %i Hz', (sampleRate) => {
    // Mono equivalent of the EBU in-phase stereo check, +3.0103 dB peak.
    const end = analyse(tone(1000, 3.5, sampleRate, Math.SQRT2 * 10 ** (-23 / 20)), sampleRate).at(-1);
    expect(raw(end, 'level.rms')).toBeCloseTo(-23, 1);
    for (const id of ['level.loudnessMomentary', 'level.loudnessShortTerm']) {
      expect(Math.abs(raw(end, id) + 23)).toBeLessThan(0.1);
    }
    expect(raw(end, 'timbre.spectralCentroid')).toBeCloseTo(1000, -1);
    expect(isLensFrame(end)).toBe(true);
  });

  it.each([432, 435, 440, 442, 446])('recovers tuning at A = %i and keeps A in chroma', (hz) => {
    const frame = analyse(tone(hz, 2, rate)).at(-1);
    expect(Math.abs(raw(frame, 'tuning.offsetCents') - 1200 * Math.log2(hz / 440))).toBeLessThan(3);
    expect(raw(frame, 'pitch.classes[12]')[9]).toBeGreaterThan(0.95);
  });

  it('counts partials and computes tristimulus on additive tones', () => {
    const pure = analyse(tone(440, 1, rate)).at(-1);
    const rich = analyse(additive(440, [0.4, 0.2, 0.1, 0.05, 0.025], 1, rate)).at(-1);
    expect(raw(pure, 'timbre.richness')).toEqual({ count: 1, tristimulus: [1, 0, 0] });
    expect(raw(rich, 'timbre.richness').count).toBe(5);
    expect(raw(rich, 'timbre.richness').tristimulus[0]).toBeCloseTo(0.4 / 0.775, 2);
    expect(raw(rich, 'timbre.spectralCentroid')).toBeGreaterThan(raw(pure, 'timbre.spectralCentroid'));
    expect(raw(pure, 'timbre.harmonicity').hnr).toBeGreaterThan(30);
    expect(raw(rich, 'timbre.harmonicity').fraction).toBeGreaterThan(0.9);
  });

  it('measures known HNR and increases percussive loudness for clicks', () => {
    const random = noise(19);
    const mixed = tone(440, 2, rate, 0.2).map((x) => x + Math.sqrt(0.006) * random());
    const mixture = analyse(mixed).slice(-50).map((f) => raw(f, 'timbre.harmonicity').hnr);
    expect(mixture.sort((a, b) => a - b)[25]).toBeCloseTo(10, 0);
    const drums = analyse(clicks(120, 4, rate));
    const toneFrames = analyse(tone(440, 4, rate));
    const percussion = (frames) => Math.max(...frames.filter((f) => f.t > 500).map((f) => raw(f, 'timbre.percussiveLoudness') ?? -120));
    expect(percussion(drums)).toBeGreaterThan(percussion(toneFrames) + 15);
  });

  it('orders a clean sine above a harmonic ramp, a piano-like decay, a snare-like hit and noise', () => {
    const seconds = 2048 / rate;
    const random = seededNoise(125);
    const sine = tone(440, seconds, rate);
    const ramp = additive(440, Array.from({ length: 19 }, (_, i) => 0.2 / (i + 1)), seconds, rate);
    const piano = additive(440, [0.2, 0.12, 0.04, 0.07, 0.03], seconds, rate)
      .map((x, i) => x * Math.exp(-24 * i / rate) + 0.052 * random());
    const snare = tone(149, seconds, rate, 0.18).map((x, i) => (x + 0.27 * random()) * Math.exp(-60 * i / rate));
    const white = new Float32Array(2048).map(() => 0.2 * random());
    const readings = [sine, ramp, piano, snare, white].map((samples) => {
      const frame = buildAnalysisFrame(samples, rate);
      return harmonicity(frame, periodicity(frame)).hnr;
    });
    expect(readings.every((db, i) => i === 0 || readings[i - 1] > db)).toBe(true);
  });

  it.each([90, 120, 180])('counts %i BPM onsets within 10% over the latest two seconds', (bpm) => {
    const frames = analyse(clicks(bpm, 8, rate));
    const average = frames.slice(-100).reduce((sum, f) => sum + raw(f, 'rhythm.onsetRate'), 0) / 100;
    expect(Math.abs(average - bpm / 60)).toBeLessThan(bpm / 600);
  });

  it('flags sustained 6 dB steps within 30 ms, independent of chunk boundaries', () => {
    const stepAt = [0.75, 1.71, 2.79, 3.91, 4.72];
    const signal = tone(1000, 6, rate, 0.009).map((x, i) => x * 2 ** stepAt.filter((s) => i >= Math.round(s * rate)).length);
    const accents = analyse(signal, rate, 701)
      .filter((frame) => raw(frame, 'level.accent').rise >= 6)
      .map((frame) => raw(frame, 'level.accent').time);
    expect(stepAt.every((s) => accents.some((t) => t >= s - 0.005 && t <= s + 0.03))).toBe(true);
  });

  it.each([0, 0.4, NaN, Infinity])('keeps silent/DC/invalid input (%s) out of pitch and timbre', (value) => {
    const frame = analyse(new Float32Array(3.5 * rate).fill(value)).at(-1);
    expect(isLensFrame(frame)).toBe(true);
    for (const id of ['tuning.offsetCents', 'timbre.spectralCentroid', 'timbre.harmonicity', 'timbre.richness', 'timbre.percussiveLoudness']) {
      expect(raw(frame, id), id).toBeNull();
    }
    expect(raw(frame, 'rhythm.onsetRate')).toBe(0);
    expect(raw(frame, 'level.loudnessMomentary')).toBeNull();
    expect(raw(frame, 'level.loudnessShortTerm')).toBeNull();
    expect(raw(frame, 'level.accent').rise).toBe(0);
    expect(raw(frame, 'level.rms')).toEqual(Number.isFinite(value) && value !== 0 ? expect.closeTo(-7.959, 2) : null);
  });

  it('handles clipped signals and all deterministic degradations', () => {
    const samples = tone(440, 0.25, rate, 0.9);
    expect(DEGRADATIONS).toHaveLength(10);
    for (const { apply } of DEGRADATIONS) {
      const result = apply(samples, rate);
      expect(result).toEqual(apply(samples, rate));
      expect(result).not.toEqual(samples);
      expect(isLensFrame(analyse(result).at(-1))).toBe(true);
    }
  });
});

it('maps exact AudioSet strings without changing genre and ignores invalid scores', () => {
  const names = new Set(Object.values(labels));
  for (const head of AST_HEADS) for (const label of head.labels) expect(names.has(label), label).toBe(true);
  const heads = pickAstHeads([0, 2, -2, NaN], ['Happy music', 'Acoustic guitar', 'Speech', 'Sad music']);
  expect(heads).toMatchObject({ mood: { 'Happy music': 0.5 }, instrument: { 'Acoustic guitar': expect.closeTo(0.881, 3) }, voice: { Speech: expect.closeTo(0.119, 3) } });
  const engine = createLensEngine({ sampleRate: rate });
  engine.receiveModel({ heads, genre: { top: 'Rock music', family: 'Rock', scores: { 'Rock music': 0.8 } } });
  expect(raw(engine.frame(100), 'mood.happy')).toBe(0.5);
  expect(raw(engine.frame(100), 'mood.sad')).toBeNull();
  expect(raw(engine.frame(100), 'style.genre').top).toBe('Rock music');
  expect(Object.keys(engine.frame(100).params)).toEqual(PARAMETERS.map((p) => p.id));
  expect(isLensFrame({ ...engine.frame(100), t: NaN })).toBe(false);
  const malformed = engine.frame(100);
  malformed.params['pitch.classes[12]'].raw = [1, 0];
  expect(isLensFrame(malformed)).toBe(false);
  expect(isLensFrame({ ...engine.frame(100), notes: ['not a note event'] })).toBe(false);
});
