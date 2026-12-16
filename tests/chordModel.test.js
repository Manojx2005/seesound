import { describe, expect, it } from 'vitest';
import { billboardSong, classOf, IGNORE, jamsSegments, NO_CHORD } from '../scripts/chord-model/labels.mjs';
import { CHORD_TEMPLATES, chordCandidates } from '../src/sound/harmony/chord.js';
import { createChordModel, MODEL_NO_CHORD, modelObservation } from '../src/sound/harmony/chordModel.js';
import { SEMITONE_BINS, SEMITONE_LOW, SIZE, semitoneSpectrum } from '../src/sound/harmony/spectrum.js';

describe('chord-model labels', () => {
  it('maps Harte labels to root * 3 + family, sevenths to their triad', () => {
    expect(classOf('C:maj')).toBe(0);
    expect(classOf('A:min')).toBe(28);
    expect(classOf('G:7')).toBe(21);
    expect(classOf('B:min7')).toBe(34);
    expect(classOf('F#:dim')).toBe(20);
    expect(classOf('D:maj/3')).toBe(6);
    expect(classOf('N')).toBe(NO_CHORD);
    expect(classOf('X')).toBe(IGNORE);
    expect(classOf('D:sus4')).toBe(IGNORE);
    expect(classOf('A:5')).toBe(IGNORE);
  });

  it('reads JAMS chord observations as timed segments', () => {
    const jams = { annotations: [{ namespace: 'chord', data: [{ time: 0, duration: 1.5, value: 'N' }, { time: 1.5, duration: 2, value: 'E:min' }] }] };
    expect(jamsSegments(jams)).toEqual([[0, 1.5, NO_CHORD], [1.5, 3.5, 13]]);
  });

  it('reads Billboard bars, dots and repeats with their timing', () => {
    const text = [
      '# title: Song', '# artist: Band', '',
      '0.0\tsilence',
      '1.0\tA, intro, | C:maj | A:min . |',
      '5.0\t| G:maj | x2',
      '9.0\tsilence',
      '10.0\tend',
    ].join('\n');
    const song = billboardSong(text);
    expect(song).toMatchObject({ title: 'Song', artist: 'Band', duration: 10 });
    expect(song.segments).toEqual([
      [0, 1, NO_CHORD],
      [1, 3, 0], [3, 4, 28], [4, 5, 28],
      [5, 7, 21], [7, 9, 21],
      [9, 10, NO_CHORD],
    ]);
  });
});

describe('semitoneSpectrum (the chord model input)', () => {
  const rate = 11025;
  const spectrumWith = (midis) => {
    const spectrum = new Float64Array(SIZE / 2 + 1);
    for (const midi of midis) spectrum[Math.round((440 * 2 ** ((midi - 69) / 12)) / (rate / SIZE))] = 1;
    return spectrum;
  };

  it('puts each note in its semitone bin, relative to the loudest', () => {
    const out = semitoneSpectrum(spectrumWith([48, 52, 55]), rate);
    expect(out).toHaveLength(SEMITONE_BINS + 1);
    for (const midi of [48, 52, 55]) expect(out[midi - SEMITONE_LOW]).toBeCloseTo(1, 5);
    expect(out[50 - SEMITONE_LOW]).toBeCloseTo(0, 9);
  });

  it('is silent for no spectrum', () => {
    expect([...semitoneSpectrum(null, rate)].every((v) => v === 0)).toBe(true);
  });
});

describe('createChordModel', () => {
  // A tiny hand-made network: the frame layer copies 2 features, the body sums the window into 37 logits.
  const window = 3;
  const doc = {
    window,
    layers: [
      { w: [[1, 0], [0, 1]], b: [0, 0] },
      { w: [Array(2 * window).fill(1)], b: [0] },
      { w: [[1]], b: [0] },
      { w: Array.from({ length: 37 }, (_, i) => [i === 5 ? 1 : 0]), b: Array(37).fill(0) },
    ],
  };

  it('returns probabilities that grow with the evidence in its window', () => {
    const model = createChordModel(doc);
    const quiet = [...model.push(Float32Array.from([0, 0]))];
    const loud = [...model.push(Float32Array.from([3, 3]))];
    expect(quiet.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    expect(loud[5]).toBeGreaterThan(quiet[5]);
    model.reset();
    expect(model.push(Float32Array.from([0, 0]))[5]).toBeCloseTo(quiet[5], 6);
  });

  it('turns class probabilities into template scores the smoother understands', () => {
    const probs = new Float32Array(37).fill(0.001);
    probs[0] = 0.9; // C major
    const rules = chordCandidates(Array.from({ length: 12 }, (_, pc) => ([0, 4, 7].includes(pc) ? 1 : 0)), null);
    const { scores } = modelObservation(probs, rules);
    expect(scores).toHaveLength(CHORD_TEMPLATES.length + 1);
    const best = scores.indexOf(Math.max(...scores));
    expect(CHORD_TEMPLATES[best]).toMatchObject({ root: 0, quality: 'major' });
    expect(scores.at(-1)).toBeLessThan(scores[best]);
    expect(MODEL_NO_CHORD).toBe(36);
  });
});
