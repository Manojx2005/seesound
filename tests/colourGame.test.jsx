// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ColourGame } from '../src/colourGame/ColourGame.jsx';
import { askingOrder, NOTES, paletteOf, SWATCHES, TUNE_BEATS } from '../src/colourGame/game.js';
import { contrast } from '../src/harmony/ink.js';
import { getPalette, resetPalette, SEESOUND } from '../src/harmony/palette.js';
import { setLang } from '../src/ui/i18n/index.js';

const sound = { wake: vi.fn(), sound: vi.fn(), play: vi.fn(), stop: vi.fn(), close: vi.fn() };

beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); localStorage.clear(); resetPalette(); setLang('en'); });
afterEach(() => { cleanup(); vi.useRealTimers(); resetPalette(); });
const wait = (ms) => act(() => { vi.advanceTimersByTime(ms); });
const tap = (name) => { fireEvent.click(screen.getByRole('button', { name })); wait(500); };

test('every note is asked once, and never right after its neighbour', () => {
  for (let i = 0; i < 40; i += 1) {
    const order = askingOrder(() => i / 40);
    expect(order.toSorted()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    order.slice(1).forEach((note, at) => expect(Math.abs(note - order[at])).toBeGreaterThan(1));
  }
});

test('seven colours make twelve, with every black key between its neighbours', () => {
  const palette = paletteOf(['#000000', '#ffffff', '#ffffff', '#ff0000', '#0000ff', '#0000ff', '#0000ff']);
  expect(palette.every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true);
  expect([palette[0], palette[1], palette[2], palette[6]]).toEqual(['#000000', '#808080', '#ffffff', '#800080']);
  expect(palette[3]).toBe('#b8b8b8'); // both neighbours alike: a darker shade
});

test('every colour stands out from the dark page', () => {
  for (const { color } of SWATCHES) expect(contrast(color, '#07050b')).toBeGreaterThan(3);
});

test('seven taps, one note each, and nothing changes before "Use my colours"', () => {
  const onClose = vi.fn();
  render(<ColourGame sound={sound} onClose={onClose} />);
  wait(400);
  expect(sound.sound).toHaveBeenCalledTimes(1);
  for (const { name } of SWATCHES.slice(0, 7)) tap(new RegExp(`^${name}$`, 'i'));
  expect(sound.wake).toHaveBeenCalledTimes(7); // in the tap itself, as iPhones need
  expect(new Set(sound.sound.mock.calls.map(([, midi]) => midi)).size).toBe(7);
  expect(screen.getByRole('heading', { name: 'Your colours' })).toBeTruthy();
  expect(getPalette()).toEqual(SEESOUND);
  const asked = sound.sound.mock.calls.map(([, midi]) => midi - 60);
  fireEvent.click(screen.getByRole('button', { name: 'Use my colours' }));
  asked.forEach((pc, i) => expect(getPalette()[pc]).toBe(SWATCHES[i].color));
  expect(JSON.parse(localStorage.getItem('seesound.colours'))).toEqual([...getPalette()]);
  expect(onClose).toHaveBeenCalledOnce();
});

test('a double tap answers once, and Back asks the note again', () => {
  render(<ColourGame sound={sound} onClose={vi.fn()} />);
  wait(400);
  expect(screen.getByRole('button', { name: 'Back' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Red' }));
  fireEvent.click(screen.getByRole('button', { name: 'Blue' }));
  wait(500);
  expect(screen.getByRole('status').textContent).toBe('Note 2 of 7');
  const [first] = sound.sound.mock.calls;
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  wait(400);
  expect(screen.getByRole('status').textContent).toBe('Note 1 of 7');
  expect(sound.sound.mock.lastCall).toEqual(first);
});

test('the tune plays, stops, and can be started again', () => {
  render(<ColourGame sound={sound} onClose={vi.fn()} />);
  wait(400);
  for (let i = 0; i < NOTES.length; i += 1) tap('Pink');
  fireEvent.click(screen.getByRole('button', { name: 'Hear a tune' }));
  expect(sound.play.mock.lastCall[0].to).toBe(TUNE_BEATS);
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
  expect(sound.stop).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Hear a tune' })).toBeTruthy();
});
