import { describe, expect, it } from 'vitest';
import { CHORD_QUALITIES, chordCandidates, chordSymbol, smoothChord } from '../src/sound/harmony/chord.js';
import { tonalKey, KEY_PROFILE_SETS } from '../src/sound/harmony/key.js';
import { chordTension, intervalReadings, spectralConsonance, harmonyChangeRate } from '../src/sound/harmony/features.js';
import { createHarmonyAnalysis, supportedChroma } from '../src/sound/harmony/analysis.js';
import { makePhrase } from '../src/sound/eval/noteCases.js';
import { createLensEngine } from '../src/sound/lensEngine.js';
import { isLensFrame } from '../src/sound/lensFrame.js';

const rate = 48000;
const chroma = (pcs) => Array.from({ length: 12 }, (_, i) => pcs.includes(i) ? 1 : 0);
const chordOf = (pcs, bass, context) => smoothChord([chordCandidates(chroma(pcs), bass, context)]);

describe('extended chords', () => {
  it('uses model evidence to confirm current pitches without adding stale or unsupported ones', () => {
    const notes = [{ pitchClass: 0, conf: .9 }, { pitchClass: 3, conf: .95 }, { pitchClass: 4, conf: .6 }];
    const spectrum = chroma([0, 4, 7]);
    const fused = supportedChroma(spectrum, notes);
    expect(fused[0]).toBeGreaterThan(spectrum[0]);
    expect(fused[3]).toBe(0);
    expect(fused[4]).toBe(spectrum[4]);
  });

  it.each(Object.entries({
    major: [0, 4, 7], minor: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10],
    dim: [0, 3, 6], aug: [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7], 5: [0, 7],
  }))('recognises a root-position %s template and its transpositions', (quality, pcs) => {
    expect(CHORD_QUALITIES[quality].intervals).toEqual(pcs);
    for (let root = 0; root < 12; root += 1) {
      const result = chordOf(pcs.map((pc) => (pc + root) % 12), { pc: root, confidence: 1 });
      expect(result, quality + ' at ' + root).toMatchObject({ root, quality, bass: root });
    }
  });
  it('labels inversions, slash chords and absent chords for evaluation', () => {
    expect(chordOf([0, 4, 7, 11], { pc: 4, confidence: .9 })).toMatchObject({ root: 0, quality: 'maj7', bass: 4, symbol: 'C:maj7/3' });
    expect(chordSymbol({ root: 0, quality: 'major', bass: 2 })).toBe('C:maj/2');
    expect(chordSymbol(null)).toBe('N');
    expect(chordOf([0], { pc: 0, confidence: 1 })).toBeNull();
    expect(chordOf([], null)).toBeNull();
  });
  it('holds through one ambiguous update and follows a settled chord change', () => {
    const c = chordCandidates(chroma([0, 4, 7]), { pc: 0, confidence: 1 });
    const d = chordCandidates(chroma([2, 5, 9]), { pc: 2, confidence: 1 });
    const weak = chordCandidates([.4, 0, .4, 0, .4, .4, 0, .4, 0, .4, 0, 0], null);
    expect(smoothChord([c, c, weak]).root).toBe(0);
    expect(smoothChord([c, c, weak, d, d])).toMatchObject({ root: 2, quality: 'minor' });
  });
});

it('compares three key profiles and exposes clarity and major–minor direction', () => {
  for (const family of Object.keys(KEY_PROFILE_SETS)) {
    const { major, minor } = KEY_PROFILE_SETS[family];
    const c = tonalKey(major, family);
    const b = tonalKey([...minor.slice(1), minor[0]], family);
    expect(c).toMatchObject({ key: { tonic: 0, mode: 'major', profile: family }, mode: expect.any(Number) });
    expect(c.mode).toBeGreaterThan(0);
    expect(c.clarity).toBeGreaterThan(.1);
    expect(b.key).toMatchObject({ tonic: 11, mode: 'minor' });
    expect(b.mode).toBeLessThan(0);
    expect(tonalKey(new Array(12).fill(1), family).key).toBeNull();
  }
});

it('reports weighted pairwise intervals with octave and unison distinguished', () => {
  for (let semitones = 0; semitones <= 12; semitones += 1) {
    const pair = [{ midi: 60, velocity: .8 }, { midi: 60 + semitones, velocity: .4 }];
    expect(intervalReadings(pair).intervals).toEqual([expect.objectContaining({ semitones, pairs: 1, weight: 1 })]);
  }
  expect(intervalReadings([{ midi: 60 }, { midi: NaN }])).toBeNull();
});

it('ranks sensory roughness and chord-to-key tension', () => {
  const scores = [0, 12, 7, 4, 2, 1].map((interval) => {
    const partials = new Map();
    for (const pitch of interval ? [440, 440 * 2 ** (interval / 12)] : [440]) {
      for (const n of [1, 2, 3]) partials.set(pitch * n, (partials.get(pitch * n) ?? 0) + 1 / n);
    }
    return spectralConsonance([...partials].map(([hz, amplitude]) => ({ hz, amplitude })));
  });
  expect(scores.every((score, i) => !i || score < scores[i - 1])).toBe(true);
  expect(spectralConsonance([])).toBeNull();
  const cMajor = { tonic: 0, mode: 'major' };
  const tension = [{ root: 0, quality: 'major' }, { root: 7, quality: '7' }, { root: 1, quality: '7' }]
    .map((chord) => chordTension(chord, cMajor));
  expect(tension[0]).toBeLessThan(tension[1]);
  expect(tension[1]).toBeLessThan(tension[2]);
  expect(chordTension(null, cMajor)).toBeNull();
  expect(harmonyChangeRate([1, 2, 3, 4], 4)).toBe(1);
});

function feed(engine, samples) {
  const frames = [];
  for (let i = 0; i < samples.length; i += 2048) frames.push(...engine.push(samples.subarray(i, i + 2048)));
  return frames;
}

it('reads a detuned major seventh over its third through capture chunks', () => {
  const notes = [40, 60, 64, 67, 71].map((midi) => ({ midi, t0: 0, t1: 1700 }));
  const audio = makePhrase(notes, 1.8, rate, -31.8);
  const analysis = createHarmonyAnalysis(rate);
  const frames = [];
  for (let i = 0; i < audio.length; i += 2048) frames.push(...analysis.push(audio.subarray(i, i + 2048), -31.8));
  const result = frames.findLast(({ time }) => time < 1.55);
  expect(result.chord).toMatchObject({ root: 0, quality: 'maj7', bass: 4 });
  expect(result.bass.midi).toBeCloseTo(40, 0);
});

it.each([0, .4, NaN, Infinity])('keeps silent, DC and non-finite frames out of harmony (%s)', (sample) => {
  const frame = feed(createLensEngine({ sampleRate: rate }), new Float32Array(rate).fill(sample)).at(-1);
  expect(isLensFrame(frame)).toBe(true);
  for (const id of ['harmony.chord', 'harmony.key', 'harmony.keyClarity', 'harmony.mode', 'pitch.bass',
    'harmony.intervals', 'harmony.consonance', 'harmony.tension']) expect(frame.params[id].raw, id).toBeNull();
});
