// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vitest';
import { summaryTitle } from '../src/components/explore/Explore.jsx';
import { setLang } from '../src/ui/i18n/index.js';
import { feelOf, paceOf, plainSummary } from '../src/components/inspector/summary.js';

const sure = (raw, conf = 0.9) => ({ raw, conf });
const frame = (t, params) => ({ frame: { t, params } });
const INSTRUMENTS = [{ id: 'instrument.guitar' }, { id: 'instrument.piano' }, { id: 'instrument.drums' }, { id: 'instrument.violin' }];

afterEach(() => {
  setLang('en');
});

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
    expect(plainSummary([])).toEqual({ style: null, key: null, tempo: null, feel: null, instruments: [] });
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
});

test('shows any reported key: its confidence is a gap to the runner-up, not a certainty', () => {
  expect(plainSummary([frame(0, { 'harmony.key': sure({ label: 'C major' }, 0.05) })]).key).toBe('C major');
});

describe('the line at the top of Explore', () => {
  const heard = (style, pace, feel) => ({ style, tempo: pace && { pace }, feel });

  test('says it is waiting before any music', () => {
    expect(summaryTitle(heard(null, null, null))).toBe('Waiting for music');
    expect(summaryTitle({ ...heard(null, null, null), key: 'C major' })).toBe('Listening…'); // the key comes first
  });

  test('is a few words long, and leaves out what is unknown or unremarkable', () => {
    expect(summaryTitle(heard('J-pop', 'upbeat', 'bright'))).toBe('Bright, upbeat J\u2011pop');
    expect(summaryTitle(heard('Classical', 'moderate', 'warm'))).toBe('Warm classical music');
    expect(summaryTitle(heard(null, 'moderate', null))).toBe('Mid-tempo music');
  });

  test('reads naturally in Japanese', () => {
    setLang('ja');
    expect(summaryTitle(heard('J-pop', 'upbeat', 'bright'))).toBe('明るく軽快なJ-POP');
    expect(summaryTitle(heard('Rock music', 'moderate', 'tense'))).toBe('緊張感のあるロック');
    expect(summaryTitle(heard(null, 'slow', 'neutral'))).toBe('ゆったりした曲');
  });
});
