// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { CloserLook } from '../src/components/inspector/CloserLook.jsx';
import { KEY_READINGS } from '../src/components/inspector/overview.js';
import { WORD_CUTS, certaintyIndex, chordPace, melodyCertainty, noteName, plainReading, repeatsHeard, topStyles } from '../src/components/inspector/plainReadings.js';
import { parameterById } from '../src/sound/registry.js';
import { toLensFrame } from '../src/sound/lensFrame.js';
import { EN } from '../src/ui/i18n/en.js';
import { setLang } from '../src/ui/i18n/index.js';
import { genreName } from '../src/ui/i18n/terms.js';
import { GENRE_LABELS } from '../src/genre/taxonomy.js';
import { EmotionPanel } from '../src/components/inspector/EmotionPanel.jsx';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const historyOf = (values) => [{ clip: 'live', elapsed: 1, frame: toLensFrame(1000, values) }];
const chord = (root) => ({ root, quality: 'major' });

describe('plainReading', () => {
  test('says speeds, rates, bars and notes the way people do', () => {
    const history = historyOf({
      'rhythm.tempo': { raw: { bpm: 88.4 } }, 'rhythm.meter': { raw: { label: '3/4', beatsPerBar: 3 } },
      'pitch.melody': { raw: 69, conf: 0.8 }, 'pitch.bass': { raw: 36 },
    });
    expect(plainReading(history, 'rhythm.tempo')).toMatchObject({ key: 'summary.bpm', vars: { bpm: 88 } });
    expect(plainReading(history, 'rhythm.meter').text).toBe('3');
    expect(plainReading(history, 'pitch.melody').text).toBe('A4');
    expect(plainReading(history, 'pitch.bass').text).toBe('C2');
    expect(melodyCertainty(history)).toEqual({ key: 'plain.certainty.2', value: 0.8 });
  });

  test('says the chord as a lead sheet does, and the key with how clear it is', () => {
    const history = historyOf({
      'harmony.chord': { raw: { root: 9, quality: 'm7', label: 'Am7/G' } }, 'harmony.keyClarity': { raw: 0.8 },
      'harmony.key': { raw: { tonic: 0, mode: 'major', label: 'C major' }, conf: 0.1 },
    });
    expect(plainReading(history, 'harmony.chord')).toEqual({ text: 'Am', value: null });
    expect(plainReading(history, 'harmony.key')).toEqual({ text: 'C major', value: 0.8 });
  });

  test('turns a level into one of three words, and says nothing without a reading', () => {
    expect(plainReading(historyOf({ 'harmony.tension': { raw: 0.1 } }), 'harmony.tension').key).toBe('plain.harmony.tension.0');
    expect(plainReading(historyOf({ 'harmony.tension': { raw: 0.9 } }), 'harmony.tension').key).toBe('plain.harmony.tension.2');
    expect(plainReading(historyOf({}), 'harmony.tension')).toBeNull();
    expect(plainReading([], 'rhythm.tempo')).toBeNull();
    expect(melodyCertainty([])).toBeNull();
  });

  test('every reading shown has a name, and every word reading its three words', () => {
    const ids = Object.values(KEY_READINGS).flat();
    expect(ids.filter((id) => !parameterById(id) || !EN['plain.' + id])).toEqual([]);
    const words = Object.keys(WORD_CUTS).flatMap((id) => [0, 1, 2].map((n) => `plain.${id}.${n}`));
    expect(words.filter((key) => !EN[key])).toEqual([]);
  });

  test('certainty and note names', () => {
    expect([0.2, 0.5, 0.9].map(certaintyIndex)).toEqual([0, 1, 2]);
    expect([60, 21].map(noteName)).toEqual(['C4', 'A0']);
  });
});

test('chordPace counts the confirmed changes per minute', () => {
  const every = (seconds, count) => Array.from({ length: count }, (_, i) => ({ ...chord(i), time: 5 + i * seconds }));
  expect(chordPace(every(3, 2))).toBeNull();
  expect(chordPace(every(3, 20)).vars.count).toBe(20);
});

test('the numbers beside the mood plane follow the same average as the words', () => {
  const history = [0.8, 0.8, -0.2].map((raw, i) => ({ clip: 'live', elapsed: i, frame: toLensFrame(1000 * (i + 1), { 'affect.valence': { raw }, 'affect.arousal': { raw: 0 } }) }));
  render(<EmotionPanel store={{ snapshot: () => history, subscribe: () => () => {} }} frozen={history} />);
  expect(screen.getByText('+0.47')).toBeTruthy();
  expect(plainReading(history, 'affect.valence').key).toBe('plain.affect.valence.2');
});

test('every style of the quick model has a Japanese name', () => {
  setLang('ja');
  const same = GENRE_LABELS.filter((name) => genreName(name) === name);
  setLang('en');
  expect(same).toEqual([]);
});

test('repeatsHeard counts earlier plays of the last four chords', () => {
  expect(repeatsHeard([0, 7, 9].map(chord))).toBeNull();
  expect(repeatsHeard([0, 7, 9, 5].map(chord))).toBe(0);
  expect(repeatsHeard([0, 7, 9, 5, 0, 7, 9, 5, 0, 7, 9, 5].map(chord))).toBe(2);
});

test('topStyles lists the strongest styles first', () => {
  const history = historyOf({ 'style.genre': { raw: { top: 'Jazz', scores: { 'Pop music': 0.2, Jazz: 0.7, Rock: 0.1, Funk: 0.05 } } } });
  expect(topStyles(history).map(({ name }) => name)).toEqual(['Jazz', 'Pop music', 'Rock']);
  expect(topStyles([])).toEqual([]);
});

describe('CloserLook', () => {
  const history = historyOf({ 'harmony.tension': { raw: 0.1, conf: 0.9 }, 'instrument.piano': { raw: 0.9, conf: 0.9 } });
  const store = { snapshot: () => history, subscribe: () => () => {} };
  const usePhone = () => vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));

  test('Harmony is four plain rows, as in the design', () => {
    render(<CloserLook store={store} frozen={null} />);
    const labels = [...document.querySelectorAll('.lens-compact-label')].map((label) => label.textContent);
    expect(labels).toEqual(['Chord now', 'Key', 'Tension', 'Chord changes']);
  });

  test('says readings and certainty in words', () => {
    render(<CloserLook store={store} frozen={null} changes={[0, 7, 9, 5].map(chord)} music={0.9} onShowAll={vi.fn()} />);
    expect(screen.getByRole('region', { name: 'Harmony' }).textContent).toMatch(/TensionLow/);
    fireEvent.click(screen.getByRole('button', { name: /^Instruments/ }));
    expect(screen.getByRole('region', { name: 'Instruments' }).textContent).toMatch(/PianoClear/);
    fireEvent.click(screen.getByRole('button', { name: /^Structure/ }));
    expect(screen.getByText('Not yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Around the music/ }));
    expect(within(screen.getByRole('region', { name: /Around the music/ })).getByText('Yes')).toBeTruthy();
  });

  test('names the same instruments as the Explore page when it is given them', () => {
    render(<CloserLook store={store} frozen={null} startGroup="instrument" instruments={[{ id: 'guitar', score: 0.8 }, { id: 'drums', score: 0.7 }]} />);
    const [panel] = screen.getAllByRole('region', { name: 'Instruments' });
    expect(panel.textContent).toMatch(/Guitar80%.*Drums70%/);
    expect(panel.textContent).not.toMatch(/Piano/);
    expect(screen.getByRole('button', { name: /^Instruments/ }).textContent).toMatch(/Guitar, Drums/);
  });

  test('on a phone: three groups first, opening and closing under their own row, then all of them', () => {
    usePhone();
    const { container } = render(<CloserLook store={store} frozen={null} onShowAll={vi.fn()} />);
    expect(container.querySelectorAll('.look-list button')).toHaveLength(4);
    expect(screen.queryByRole('region')).toBeNull();
    const harmony = screen.getByRole('button', { name: /^Harmony/ });
    fireEvent.click(harmony);
    expect(harmony.getAttribute('aria-expanded')).toBe('true');
    expect(harmony.nextElementSibling.className).toBe('look-panel');
    fireEvent.click(harmony);
    expect(screen.queryByRole('region')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All readings' }));
    expect(container.querySelectorAll('.look-list button')).toHaveLength(13);
  });
});
