import { describe, expect, it } from 'vitest';
import { harmonyColor } from '../src/harmony/colors.js';
import { CHANGE_HISTORY, applyHarmonyEvents, initialHarmony } from '../src/harmony/state.js';
import { CIRCLE_OF_FIFTHS, chordRole, chordTones, diatonicChords, shortName } from '../src/harmony/theory.js';
import { analyseChart, beatsUntil, chartFromEvents, segmentIndexAt } from '../src/learn/chart.js';
import { predictNext } from '../src/learn/predict.js';
import { addClicks, beatTimes, tones } from './fixtures/synth.js';

const C_MAJOR = { tonic: 0, mode: 'major', label: 'C major' };
const A_MINOR = { tonic: 9, mode: 'minor', label: 'A minor' };
const chord = (root, quality, isClear = true) => ({ root, quality, isClear, label: `${root} ${quality}` });
const beat = (time, c, key = C_MAJOR) => ({ type: 'beat', time, bpm: 120, chord: c, key });

describe('theory', () => {
  it('names chords the way a lead sheet does, with their notes', () => {
    expect(shortName({ root: 9, quality: 'minor' })).toBe('Am');
    expect(shortName({ root: 6, quality: 'major' })).toBe('F♯');
    expect(chordTones({ root: 0, quality: 'major' })).toEqual(['C', 'E', 'G']);
    expect(chordTones({ root: 9, quality: 'minor' })).toEqual(['A', 'C', 'E']);
  });

  it('gives each chord its numeral and function in a major key', () => {
    expect(chordRole({ root: 0, quality: 'major' }, C_MAJOR)).toMatchObject({ numeral: 'I', function: 'tonic', isDiatonic: true });
    expect(chordRole({ root: 5, quality: 'major' }, C_MAJOR)).toMatchObject({ numeral: 'IV', function: 'subdominant' });
    expect(chordRole({ root: 7, quality: 'major' }, C_MAJOR)).toMatchObject({ numeral: 'V', function: 'dominant', tension: 0.9 });
    expect(chordRole({ root: 9, quality: 'minor' }, C_MAJOR)).toMatchObject({ numeral: 'vi', function: 'tonic' });
  });

  it('marks borrowed chords as outside the key', () => {
    expect(chordRole({ root: 10, quality: 'major' }, C_MAJOR)).toMatchObject({ numeral: '♭VII', function: 'outside', isDiatonic: false });
    expect(chordRole({ root: 4, quality: 'major' }, C_MAJOR)).toMatchObject({ numeral: 'III', function: 'outside' });
    expect(chordRole({ root: 1, quality: 'major' }, C_MAJOR).numeral).toBe('♭II');
  });

  it('accepts the major V in a minor key', () => {
    expect(chordRole({ root: 4, quality: 'major' }, A_MINOR)).toMatchObject({ numeral: 'V', function: 'dominant', isDiatonic: true });
    expect(chordRole({ root: 9, quality: 'minor' }, A_MINOR)).toMatchObject({ numeral: 'i', function: 'tonic' });
    expect(chordRole({ root: 0, quality: 'major' }, A_MINOR).numeral).toBe('III');
  });

  it('needs both a chord and a key', () => {
    expect(chordRole(null, C_MAJOR)).toBeNull();
    expect(chordRole({ root: 0, quality: 'major' }, null)).toBeNull();
  });

  it('lists the triads of a key', () => {
    expect(diatonicChords(C_MAJOR).map(shortName)).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am']);
    expect(diatonicChords(A_MINOR).map(shortName)).toEqual(['Am', 'C', 'Dm', 'E', 'Em', 'F', 'G']);
    expect(diatonicChords(null)).toEqual([]);
  });

  it('orders roots round the circle of fifths', () => {
    expect(CIRCLE_OF_FIFTHS.slice(0, 4)).toEqual([0, 7, 2, 9]);
    expect(new Set(CIRCLE_OF_FIFTHS).size).toBe(12);
  });
});

describe('confirmed chord changes', () => {
  it('confirms a chord after two beats, dated from its first beat', () => {
    const state = applyHarmonyEvents(initialHarmony, [beat(0.5, chord(0, 'major')), beat(1, chord(0, 'major')), beat(1.5, chord(0, 'major'))]);
    expect(state.changes).toHaveLength(1);
    expect(state.changes[0]).toMatchObject({ id: 1, root: 0, quality: 'major', time: 0.5, color: harmonyColor(0, 'major') });
    expect(state.beats.map((b) => b.isChange)).toEqual([false, true, false]);
  });

  it('ignores a one-beat blip and unclear beats', () => {
    const events = [beat(0.5, chord(0, 'major')), beat(1, chord(0, 'major')), beat(1.5, chord(7, 'major')),
      beat(2, chord(0, 'major')), beat(2.5, chord(5, 'major', false)), beat(3, null)];
    const state = applyHarmonyEvents(initialHarmony, events);
    expect(state.changes.map((c) => c.root)).toEqual([0]);
    expect(state.candidate).toBeNull();
  });

  it('starts a new chord at the beat before its first beat', () => {
    const events = [0.5, 1, 1.5].map((t) => beat(t, chord(0, 'major'))).concat([beat(2, chord(7, 'major')), beat(2.5, chord(7, 'major'))]);
    const state = applyHarmonyEvents(initialHarmony, events);
    expect(state.changes.at(-1)).toMatchObject({ id: 2, root: 7, time: 1.5 });
  });

  it('keeps a bounded history', () => {
    const events = [];
    for (let i = 0; i < CHANGE_HISTORY + 5; i += 1) {
      const c = chord(i % 2 ? 7 : 0, 'major');
      events.push(beat(i, c), beat(i + 0.5, c));
    }
    const state = applyHarmonyEvents(initialHarmony, events);
    expect(state.changes).toHaveLength(CHANGE_HISTORY);
    expect(state.changes.at(-1).id).toBe(CHANGE_HISTORY + 5);
  });

  it('passes ticks through and keeps the key when a beat has none', () => {
    const tick = { type: 'tick', key: C_MAJOR, bpm: 100, chord: chord(0, 'major') };
    const state = applyHarmonyEvents(initialHarmony, [tick, { ...beat(1, chord(0, 'major')), key: null }, { type: 'other' }]);
    expect(state.key).toEqual(C_MAJOR);
    expect(state.bpm).toBe(120);
  });
});

describe('predictNext', () => {
  const run = (...roots) => roots.map(([root, quality]) => ({ root, quality, key: C_MAJOR }));
  const C = [0, 'major'];
  const G = [7, 'major'];
  const Am = [9, 'minor'];
  const F = [5, 'major'];

  it('follows a progression it has heard before', () => {
    const next = predictNext(run(C, G, Am, F, C, G, Am, F, C, G));
    expect(next).toMatchObject({ root: 9, quality: 'minor', basis: 'pattern' });
    expect(next.matched).toBeGreaterThan(3);
    expect(next.confidence).toBeGreaterThan(0.7);
    expect(next.color).toBe(harmonyColor(9, 'minor'));
  });

  it('is less sure after hearing a pattern once', () => {
    const next = predictNext(run(C, G, Am, F, C));
    expect(next).toMatchObject({ root: 7, basis: 'pattern', seen: 1 });
    expect(next.confidence).toBeLessThan(0.7);
  });

  it('falls back to the usual move for the chord function', () => {
    expect(predictNext(run(G), null, { model: null })).toMatchObject({ root: 0, quality: 'major', basis: 'theory', confidence: 0.25 });
    expect(predictNext(run(F), null, { model: null })).toMatchObject({ root: 7, quality: 'major', basis: 'theory' });
    expect(predictNext(run(C), null, { model: null })).toMatchObject({ root: 5, basis: 'theory' });
    expect(predictNext([{ root: 4, quality: 'major' }], A_MINOR, { model: null })).toMatchObject({ root: 9, quality: 'minor' });
  });

  it('says nothing without chords or a key', () => {
    expect(predictNext([])).toBeNull();
    expect(predictNext([{ root: 0, quality: 'major' }])).toBeNull();
  });
});

describe('file chord chart', () => {
  it('joins beats into chords, folds one-beat blips and finds the main key', () => {
    const beats = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5].map((t, i) => {
      if (i < 5) return beat(t, chord(0, 'major'));
      if (i === 5) return beat(t, chord(2, 'minor')); // one-beat blip
      return beat(t, i === 8 ? chord(7, 'major', false) : chord(7, 'major'));
    });
    const chart = chartFromEvents({ beats, ticks: [] });
    expect(chart.segments.map((s) => [s.root, s.start, s.end])).toEqual([[0, 0, 2.5], [7, 2.5, 4.5]]);
    expect(chart.key).toEqual(C_MAJOR);
    expect(chart.beatSeconds).toBe(0.5);
    expect(chart.segments[0].color).toBe(harmonyColor(0, 'major'));
  });

  it('uses ticks when there is no steady beat', () => {
    const ticks = [1, 1.5, 2, 2.5, 3].map((time) => ({ type: 'tick', time, chord: chord(9, 'minor'), key: A_MINOR }));
    const chart = chartFromEvents({ beats: [], ticks });
    expect(chart.segments).toHaveLength(1);
    expect(chart.segments[0]).toMatchObject({ root: 9, start: 0.4, end: 2.4 });
    expect(chart.beatSeconds).toBeNull();
  });

  it('finds the chord playing at a time and the beats left', () => {
    const segments = [{ start: 0, end: 2 }, { start: 2, end: 4 }, { start: 5, end: 6 }];
    expect([-1, 0, 1.9, 2, 4.5, 5.5, 7].map((t) => segmentIndexAt(segments, t))).toEqual([-1, 0, 0, 1, -1, 2, -1]);
    expect(beatsUntil(segments[0], 0.1, 0.5)).toBe(4);
    expect(beatsUntil(segments[0], 1.99, 0.5)).toBe(1);
    expect(beatsUntil(segments[0], 1, null)).toBeNull();
    expect(beatsUntil(null, 1, 0.5)).toBeNull();
  });

  it('charts a C–Am–F–G progression from audio', () => {
    const RATE = 22050;
    const BARS = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
    const parts = [...BARS, ...BARS].map((notes) => tones(notes, 2, RATE));
    const audio = new Float32Array(parts.length * 2 * RATE);
    parts.forEach((part, i) => audio.set(part, i * 2 * RATE));
    addClicks(audio, beatTimes(120, audio.length / RATE - 0.01, 0), RATE);
    const chart = analyseChart(audio, RATE);
    const names = chart.segments.map(shortName);
    expect(names.join(' ')).toContain('C Am F G C Am F G'.slice(names[0] === 'C' ? 0 : 2, 15));
    expect(chart.key).toMatchObject({ tonic: 0, mode: 'major' });
  });
});
