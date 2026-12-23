// @vitest-environment jsdom
// Guards for the work kept off the page's render path: level updates, invisible chord bookkeeping, model input, FFT.
import { act, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fft, hannWindow, magnitudeSpectrum, realMagnitudes } from '../src/audio/fft.js';
import { DockStatus } from '../src/components/Controls.jsx';
import { applyHarmonyEvents, initialHarmony, isSameHarmonyView } from '../src/harmony/state.js';
import { watchSize } from '../src/ar/watchSize.js';
import { createLevelStore } from '../src/hooks/levelStore.js';
import { modelInput } from '../src/model/modelInput.js';
import { decodePacked } from '../src/sound/packedLayer.js';

/** Deterministic noise in [-0.5, 0.5). */
const noise = (length) => {
  let seed = 7;
  return Float32Array.from({ length }, () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  });
};

const complexMagnitudes = (signal) => {
  const re = Float64Array.from(signal);
  const im = new Float64Array(signal.length);
  fft(re, im);
  return re.slice(0, signal.length / 2 + 1).map((value, k) => Math.hypot(value, im[k]));
};

describe('realMagnitudes', () => {
  test.each([4, 8, 512, 4096])('matches the full complex FFT for %i samples', (length) => {
    const signal = noise(length);
    const expected = complexMagnitudes(signal);
    const actual = realMagnitudes(signal);
    expect(actual).toHaveLength(length / 2 + 1);
    actual.forEach((value, k) => expect(value).toBeCloseTo(expected[k], 8));
  });

  test('magnitudeSpectrum applies the window first', () => {
    const signal = noise(1024);
    const window = hannWindow(1024);
    const expected = complexMagnitudes(signal.map((value, i) => value * window[i]));
    magnitudeSpectrum(signal, window).forEach((value, k) => expect(value).toBeCloseTo(expected[k], 5));
  });
});

describe('level store', () => {
  test('notifies on a change only, and stops after unsubscribing', () => {
    const store = createLevelStore();
    const notify = vi.fn();
    const unsubscribe = store.subscribe(notify);
    store.set(0.2);
    store.set(0.2);
    expect(notify).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.set(0.3);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(store.get()).toBe(0.3);
  });

  test('moves the meter without its parent rendering again', () => {
    const store = createLevelStore();
    const parentRendered = vi.fn();
    function Parent() {
      parentRendered();
      return <DockStatus model={{ status: 'ready' }} session={{ status: 'listening' }} levelStore={store} />;
    }
    render(<Parent />);
    act(() => store.set(0.1));
    expect(screen.getByRole('meter').getAttribute('aria-valuetext')).toBe('-20 dB');
    expect(parentRendered).toHaveBeenCalledTimes(1);
  });
});

describe('isSameHarmonyView', () => {
  const chordFrame = (time) => ({ type: 'chord', time, chord: { root: 0, quality: 'major', label: 'C', isClear: true }, key: null });

  test('chord frames that confirm nothing leave the view unchanged; the confirming one changes it', () => {
    const first = applyHarmonyEvents(initialHarmony, [chordFrame(0)]);
    expect(first).not.toBe(initialHarmony);
    expect(isSameHarmonyView(initialHarmony, first)).toBe(true);
    const confirmed = applyHarmonyEvents(first, [chordFrame(0.1), chordFrame(0.2), chordFrame(0.3)]);
    expect(confirmed.changes).toHaveLength(1);
    expect(isSameHarmonyView(first, confirmed)).toBe(false);
  });
});

describe('modelInput', () => {
  test('resamples and boosts quiet audio, reporting the boost', () => {
    const quiet = noise(48000).map((value) => value * 0.01);
    const { samples, gainDb } = modelInput(quiet, 48000, 16000);
    expect(samples).toHaveLength(16000);
    expect(gainDb).toBeGreaterThan(20);
  });
});

test('the chord lane position is not inherited by its blocks', () => {
  expect(readFileSync('src/learn/learn.css', 'utf8')).toMatch(/@property --t \{[^}]*inherits: false/);
});

describe('packed weights', () => {
  test('are unpacked once, however many models use them', () => {
    const layer = { rows: 2, cols: 2, scales: [0.5, 2], q: btoa(String.fromCharCode(1, 255, 127, 128)), b: [0.25, -1] };
    const decoded = decodePacked(layer);
    expect([...decoded.weights]).toEqual([0.5, -0.5, 254, -256]);
    expect([...decoded.bias]).toEqual([0.25, -1]);
    expect(decodePacked(layer)).toBe(decoded);
  });
});

describe('watchSize', () => {
  test('measures only when the size changes, and says when the element is scrolled away', () => {
    const observers = {};
    const observer = (name) => class { constructor(notify) { observers[name] = this; this.notify = notify; this.disconnect = vi.fn(); } observe() {} };
    vi.stubGlobal('ResizeObserver', observer('resize'));
    vi.stubGlobal('IntersectionObserver', observer('seen'));
    let width = 300;
    const measured = vi.fn(() => width);
    const watched = watchSize({ get clientWidth() { return measured(); }, clientHeight: 200 });
    width = 400;
    expect([watched.size(), watched.size()]).toEqual([[300, 200], [300, 200]]);
    expect(measured).toHaveBeenCalledTimes(1);
    observers.resize.notify();
    expect(watched.size()).toEqual([400, 200]);
    observers.seen.notify([{ isIntersecting: false }]);
    expect(watched.isSeen()).toBe(false);
    watched.stop();
    expect(observers.seen.disconnect).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
