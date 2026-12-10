import { describe, expect, it } from 'vitest';
import { buildAnalysisFrame, createFrameCache, FFT_SIZE } from '../src/sound/frame.js';
import { createLensEngine } from '../src/sound/lensEngine.js';
import { isLensFrame } from '../src/sound/lensFrame.js';
import { createMelodyTracker } from '../src/sound/extractors/melody.js';
import {
  computeMfcc, createAttackTracker, createMfccExtractor, distortionScore,
  octaveBandsDb, psychoacousticRoughness, psychoacousticSharpness, spectralFlatness, spectralRolloff,
} from '../src/sound/extractors/timbreExtra.js';
import { createReverbTracker, stereoReadings, stereoStats } from '../src/sound/extractors/space.js';
import { createStructureTracker } from '../src/sound/extractors/structure.js';
import { loudnessRange } from '../src/sound/extractors/level.js';
import { estimateMeter } from '../src/rhythm/meter.js';
import { formatReading } from '../src/components/inspector/ParamRow.jsx';
import { additive, chord, midiHz, seededNoise, tone } from '../src/sound/eval/synthetic.js';
import { reverb } from '../src/sound/eval/degrade.js';

const RATE = 48000;
const cache = createFrameCache(RATE);

describe('Phase 7 timbre & psychoacoustic extractors', () => {
  it('returns null safely on silence across scalar and vector extractors', () => {
    const silent = buildAnalysisFrame(new Float32Array(FFT_SIZE), RATE, cache);
    expect(spectralFlatness(silent)).toBeNull();
    expect(spectralRolloff(silent)).toBeNull();
    expect(octaveBandsDb(silent)).toBeNull();
    expect(createMfccExtractor(RATE)(silent.spectrum, silent.power)).toBeNull();
    expect(distortionScore(silent, null).raw).toBeNull();
    expect(psychoacousticRoughness(silent)).toBeNull();
    expect(psychoacousticSharpness(silent)).toBeNull();
  });

  it('measures flatness, rolloff, calibrated octave bands, MFCC, distortion, roughness, and sharpness accurately', () => {
    const sine1k = buildAnalysisFrame(tone(1000, FFT_SIZE / RATE, RATE, Math.SQRT2 * 0.1), RATE, cache);
    expect(spectralFlatness(sine1k)).toBeLessThan(0.02);
    expect(Math.abs(spectralRolloff(sine1k) - 1000) / 1000).toBeLessThan(0.02);
    const bands = octaveBandsDb(sine1k);
    expect(bands).toHaveLength(7);
    expect(bands[3]).toBeCloseTo(-20, 0); // 500-2000 Hz band at -20 dBFS
    expect(Math.abs(psychoacousticSharpness(sine1k) - 1.0)).toBeLessThan(0.05);

    const rand = seededNoise(13);
    const noiseFrame = buildAnalysisFrame(Float32Array.from({ length: FFT_SIZE }, () => 0.2 * rand()), RATE, cache);
    expect(spectralFlatness(noiseFrame)).toBeGreaterThan(0.95);

    const mfcc = createMfccExtractor(RATE)(sine1k.spectrum, sine1k.power);
    const ref = computeMfcc(sine1k.spectrum, sine1k.power, RATE);
    expect(mfcc).toHaveLength(13);
    expect(mfcc).toEqual(ref);

    const cleanTone = tone(330, FFT_SIZE / RATE, RATE, 0.25);
    const clippedTone = Float32Array.from(cleanTone, (x) => 0.35 * Math.tanh(12 * x));
    const cleanDist = distortionScore(buildAnalysisFrame(cleanTone, RATE, cache), { f0: 330 });
    const overDist = distortionScore(buildAnalysisFrame(clippedTone, RATE, cache), { f0: 330 });
    expect(overDist.raw).toBeGreaterThan(cleanDist.raw + 0.3);
    expect(distortionScore(buildAnalysisFrame(cleanTone, RATE, cache), { f0: 330 }, 0.9).conf).toBe(0.8);

    const roughSine = psychoacousticRoughness(sine1k);
    const roughComplex = psychoacousticRoughness(buildAnalysisFrame(additive(440, [0.3, 0.3], FFT_SIZE / RATE, RATE), RATE, cache));
    expect(roughSine).toBe(0);
    expect(roughComplex).toBeGreaterThanOrEqual(0);
  });

  it('tracks log attack time on rising envelopes', () => {
    const tracker = createAttackTracker(RATE);
    const attackSec = 0.08;
    const lead = 0.15;
    const samples = Float32Array.from({ length: RATE }, (_, i) => {
      const t = i / RATE;
      if (t < lead) return 0;
      const env = Math.min(1, (t - lead) / attackSec);
      return 0.25 * env * Math.sin(2 * Math.PI * 440 * t);
    });
    const res = tracker.push(samples);
    expect(res).toBeTruthy();
    expect(Math.abs(res.ms - 64) / 64).toBeLessThan(0.1);
    expect(res.logAttack).toBeCloseTo(Math.log10(res.ms / 1000), 5);
  });
});

describe('Phase 7 space, structure, loudness range, meter, and melody extractors', () => {
  it('computes stereo pan and width and ignores single-channel or unplugged mic interfaces', () => {
    const src = tone(440, 0.1, RATE, 0.25);
    expect(stereoStats([src], false)).toBeNull();
    expect(stereoStats([src, new Float32Array(src.length)], true)).toBeNull();
    expect(stereoReadings(null).pan.raw).toBeNull();

    // Hard left on file playback
    const leftOnly = stereoReadings(stereoStats([src, new Float32Array(src.length)], false));
    expect(leftOnly.pan.raw).toBeCloseTo(-1, 2);
    expect(leftOnly.width.raw).toBeCloseTo(0, 2);

    // Mono centered
    const centered = stereoReadings(stereoStats([src, src], false));
    expect(centered.pan.raw).toBeCloseTo(0, 2);
    expect(centered.width.raw).toBeCloseTo(0, 2);

    // Independent noise -> wide
    const r1 = seededNoise(1);
    const r2 = seededNoise(2);
    const a = Float32Array.from({ length: 4096 }, () => 0.2 * r1());
    const b = Float32Array.from({ length: 4096 }, () => 0.2 * r2());
    const wide = stereoReadings(stereoStats([a, b], false));
    expect(wide.width.raw).toBeGreaterThan(0.95);
  });

  it('orders dry and reverberant bursts and fuses AST reverberation score', () => {
    const dry = Float32Array.from({ length: 4 * RATE }, (_, i) => {
      const t = i / RATE;
      const c = t % 1.3;
      return c >= 0.08 && c <= 0.16 ? 0.45 * Math.sin(2 * Math.PI * 520 * t) : 0;
    });
    const wet = reverb(dry, RATE, 2.0);
    const rDry = createReverbTracker(RATE).push(dry).raw;
    const rWet = createReverbTracker(RATE).push(wet).raw;
    expect(rWet).toBeGreaterThan(rDry);
    expect(createReverbTracker(RATE).push(new Float32Array(1024), 0.8).raw).toBeCloseTo(0.8, 3);
  });

  it('computes EBU 3342 loudness range, meter, structure novelty/trend, and melody tracking', () => {
    expect(loudnessRange([-20, -20])).toBeNull();
    const history = [...Array(20).fill(-20), ...Array(20).fill(-30)];
    expect(loudnessRange(history)).toBeCloseTo(10, 1);

    // Meter: 3/4 vs 4/4 synthetic beat envelopes
    const makeEnv = (beatsPerBar) => {
      const env = new Array(320).fill(0);
      for (let b = 0; b < 14; b += 1) {
        env[10 + b * 20] = b % beatsPerBar === 0 ? 1.0 : 0.25;
      }
      return env;
    };
    expect(estimateMeter(makeEnv(3), makeEnv(3), { period: 20, phase: 270 })?.beatsPerBar).toBe(3);
    expect(estimateMeter(makeEnv(4), makeEnv(4), { period: 20, phase: 270 })?.beatsPerBar).toBe(4);
    expect(estimateMeter(new Array(20).fill(0), [], null)).toBeNull();

    // Structure novelty & trend
    const st = createStructureTracker();
    let out;
    for (let i = 0; i < 16; i += 1) {
      const sec2 = i >= 9;
      out = st.step({
        time: i * 0.5,
        chroma: sec2 ? [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0] : [1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
        bandsDb: sec2 ? [-50, -40, -30, -15, -10, -12, -20] : [-20, -15, -25, -40, -60, -70, -80],
        loudness: -35 + i * 1.5,
        onsetRate: 1 + i * 0.3,
        centroid: 300 * 2 ** (i * 0.15),
      });
    }
    expect(out.energyTrend.raw).toBeGreaterThan(0.5);
    expect(out.novelty.raw).toBeGreaterThan(0.2);

    // Melody skyline from polyphonic model notes
    const mel = createMelodyTracker(RATE);
    const frame = buildAnalysisFrame(chord([60, 64, 67], FFT_SIZE / RATE, RATE), RATE, cache);
    const res = mel.step({
      frame, period: null, harm: null, tuning: 0, time: 0.5, publishSlow: true,
      activeNotes: [{ midi: 60, t1: null, conf: 0.9 }, { midi: 67, t1: null, conf: 0.85 }],
    });
    expect(res.melody.raw).toBeCloseTo(67, 0);
  });

  it('produces valid LensFrames and human-readable formatting for all Phase 7 shapes', () => {
    const engine = createLensEngine({ sampleRate: RATE });
    const samples = tone(midiHz(69), 0.5, RATE, 0.2);
    const stereo = stereoStats([samples.subarray(0, 2048), samples.subarray(0, 2048)], false);
    engine.receiveModel({
      heads: { context: { Applause: 0.7 }, event: { Rain: 0.4 }, effect: { Distortion: 0.2, Reverberation: 0.3 } },
      detail: { top: 'City Pop', genre: 'Pop', label: 'Pop · City Pop', score: 0.74 },
    });
    const frames = engine.push(samples, { stereo });
    const latest = frames.at(-1);
    expect(isLensFrame(latest)).toBe(true);
    expect(latest.params['style.detail'].raw.label).toBe('Pop · City Pop');
    expect(latest.params['context.applause'].raw).toBe(0.7);
    expect(latest.params['sound.event.rain'].raw).toBe(0.4);

    expect(formatReading([-20, -18, -15, -12, -14, -22, -30], 'dB', 'vector')).toContain('Sub');
    expect(formatReading(Array(13).fill(1.5), '', 'vector')).toContain('c0 1.5');
    expect(formatReading({ rate: 5.5, depth: 35 }, 'Hz', 'scalar')).toBe('5.5 Hz · ±35 cents');
    expect(formatReading({ logAttack: -1.5, ms: 31.6 }, 'log10 s', 'scalar')).toContain('31.6 ms');
    expect(formatReading({ lra: 10.2, crest: 9.5 }, 'LU', 'scalar')).toContain('10.2 LU');
  });
});
