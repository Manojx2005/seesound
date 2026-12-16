// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { SoundSummary } from '../src/components/inspector/SoundSummary.jsx';
import { feelOf, paceOf, plainSummary } from '../src/components/inspector/summary.js';

const sure = (raw, conf = 0.9) => ({ raw, conf });
const frame = (t, params) => ({ frame: { t, params } });
const INSTRUMENTS = [{ id: 'instrument.guitar' }, { id: 'instrument.piano' }, { id: 'instrument.drums' }, { id: 'instrument.violin' }];

afterEach(cleanup);

describe('paceOf and feelOf', () => {
  test('tempo words', () => {
    expect([60, 90, 120, 150].map(paceOf)).toEqual(['slow', 'moderate', 'upbeat', 'fast']);
  });
  test('feel from valence and arousal', () => {
    expect(feelOf(0.5, 0.5)).toBe('bright');
    expect(feelOf(0.5, -0.5)).toBe('warm');
    expect(feelOf(-0.5, 0.5)).toBe('tense');
    expect(feelOf(-0.5, -0.5)).toBe('sad');
    expect(feelOf(0.02, -0.05)).toBe('neutral');
  });
});

describe('plainSummary', () => {
  test('is empty until there is a sure reading', () => {
    expect(plainSummary([])).toEqual({ style: null, key: null, tempo: null, feel: null, instruments: [], chords: [] });
    const unsure = [frame(0, { 'rhythm.tempo': sure({ bpm: 100 }, 0.1) })];
    expect(plainSummary(unsure).tempo).toBeNull();
  });

  test('reads style, key, median tempo, feel and the top instruments', () => {
    const history = [0, 500, 1000].map((t, i) => frame(t, {
      'style.genre': sure({ top: 'Pop music' }),
      'harmony.key': sure({ label: 'C major' }),
      'rhythm.tempo': sure({ bpm: [99, 101, 140][i] }), // one outlier: the median ignores it
      'affect.valence': sure(0.3),
      'affect.arousal': sure(0.2),
      'instrument.guitar': { raw: 0.8, value: 0.8, conf: 1 },
      'instrument.piano': { raw: 0.05, value: 0.05, conf: 1 },
      'instrument.drums': { raw: 0.5, value: 0.5, conf: 1 },
      'instrument.violin': { raw: 0.3, value: 0.3, conf: 1 },
    }));
    const summary = plainSummary(history, INSTRUMENTS);
    expect(summary.style).toBe('Pop music');
    expect(summary.key).toBe('C major');
    expect(summary.tempo).toEqual({ bpm: 101, pace: 'moderate' });
    expect(summary.feel).toBe('bright');
    expect(summary.instruments.map(({ id }) => id)).toEqual(['instrument.guitar', 'instrument.drums', 'instrument.violin']);
  });

  test('chords: repeats collapsed, last four, only from the last 12 s', () => {
    const labels = ['D', 'C', 'C', 'G', 'G', 'Am', 'F', 'C'];
    const history = labels.map((label, i) => frame(i * 2000, { 'harmony.chord': sure({ label }) }));
    expect(plainSummary(history).chords).toEqual(['G', 'Am', 'F', 'C']); // D and the first C are older than 12 s
  });
});

test('shows any reported key: its confidence is a gap to the runner-up, not a certainty', () => {
  expect(plainSummary([frame(0, { 'harmony.key': sure({ label: 'C major' }, 0.05) })]).key).toBe('C major');
});

test('writes chords the usual way', () => {
  const history = ['C major', 'C major/B', 'A minor', 'Cmaj7'].map((label, i) => frame(i * 500, { 'harmony.chord': sure({ label }) }));
  expect(plainSummary(history).chords).toEqual(['C', 'C/B', 'Am', 'Cmaj7']);
});

describe('SoundSummary', () => {
  test('shows placeholders of the same layout before any music', () => {
    const empty = [];
    const store = { subscribe: () => () => {}, snapshot: () => empty };
    render(<SoundSummary store={store} />);
    expect(screen.getByRole('heading', { name: 'In plain words' })).toBeTruthy();
    expect(screen.getAllByText('…')).toHaveLength(6);
  });

  test('says it in words', () => {
    const history = [frame(0, {
      'harmony.key': sure({ label: 'A minor' }),
      'rhythm.tempo': sure({ bpm: 70 }),
      'affect.valence': sure(-0.4),
      'affect.arousal': sure(-0.3),
    })];
    render(<SoundSummary store={{ subscribe: () => () => {}, snapshot: () => history }} />);
    expect(screen.getByText('A minor')).toBeTruthy();
    expect(screen.getByText('Slow')).toBeTruthy();
    expect(screen.getByText('70 beats a minute')).toBeTruthy();
    expect(screen.getByText('Sad and quiet')).toBeTruthy();
  });
});
