import { describe, expect, test } from 'vitest';
import { HOLD_MS, emaAlpha, hysteresis, meterLevel, stableOrder, stickyChoice } from '../src/ui/stabilize.js';

describe('emaAlpha', () => {
  test('grows with elapsed time and is 1 for no history', () => {
    expect(emaAlpha(0, 2000)).toBe(1);
    expect(emaAlpha(2000, 2000)).toBeCloseTo(1 - Math.exp(-1));
    expect(emaAlpha(500, 2000)).toBeLessThan(emaAlpha(1500, 2000));
  });
});

describe('stickyChoice', () => {
  test('shows the first value immediately', () => {
    expect(stickyChoice(null, 'rock', 'Rock', 0)).toMatchObject({ key: 'rock', value: 'Rock' });
  });

  test('ignores a challenger until it has led for the hold time', () => {
    let s = stickyChoice(null, 'rock', 'Rock', 0);
    s = stickyChoice(s, 'pop', 'Pop', 1000);
    expect(s.key).toBe('rock');
    s = stickyChoice(s, 'pop', 'Pop', 1000 + HOLD_MS - 1);
    expect(s.key).toBe('rock');
    s = stickyChoice(s, 'pop', 'Pop', 1000 + HOLD_MS);
    expect(s).toMatchObject({ key: 'pop', value: 'Pop', pendingKey: null });
  });

  test('a flickering challenger never takes over, and the current value can refresh its details', () => {
    let s = stickyChoice(null, 'rock', 'Rock 60%', 0);
    for (let t = 1000; t < 20000; t += 1000) s = stickyChoice(s, t % 2000 ? 'pop' : 'rock', t % 2000 ? 'Pop' : 'Rock 61%', t);
    expect(s.key).toBe('rock');
    expect(s.value).toBe('Rock 61%');
  });

  test('switching challengers restarts the clock', () => {
    let s = stickyChoice(null, 'rock', 'Rock', 0);
    s = stickyChoice(s, 'pop', 'Pop', 0);
    s = stickyChoice(s, 'jazz', 'Jazz', HOLD_MS - 100);
    s = stickyChoice(s, 'jazz', 'Jazz', HOLD_MS + 100);
    expect(s.key).toBe('rock');
  });
});

describe('hysteresis', () => {
  test('turns on above "on" and off only below "off"', () => {
    const t = { on: 0.55, off: 0.4 };
    expect(hysteresis(false, 0.5, t)).toBe(false);
    expect(hysteresis(false, 0.6, t)).toBe(true);
    expect(hysteresis(true, 0.45, t)).toBe(true);
    expect(hysteresis(true, 0.39, t)).toBe(false);
  });
});

describe('stableOrder', () => {
  const items = (pairs) => pairs.map(([label, score]) => ({ label, score }));

  test('keeps the previous order for small changes', () => {
    const out = stableOrder(['Techno', 'House'], items([['Techno', 0.30], ['House', 0.31]]));
    expect(out.map((i) => i.label)).toEqual(['Techno', 'House']);
  });

  test('swaps when a genre clearly overtakes, and places new ones by score', () => {
    const out = stableOrder(['Techno', 'House'], items([['Techno', 0.2], ['House', 0.4], ['Trance', 0.3]]));
    expect(out.map((i) => i.label)).toEqual(['House', 'Trance', 'Techno']);
  });

  test('drops labels that are gone and does not mutate input', () => {
    const input = items([['Jazz', 0.5]]);
    const out = stableOrder(['Rock', 'Jazz'], input);
    expect(out.map((i) => i.label)).toEqual(['Jazz']);
    expect(out).not.toBe(input);
  });
});

describe('meterLevel', () => {
  test('rises instantly and falls back smoothly', () => {
    expect(meterLevel(0.1, 0.5, 16)).toBe(0.5);
    const after = meterLevel(0.5, 0.01, 100, 350);
    expect(after).toBeCloseTo(0.5 * Math.exp(-100 / 350));
    expect(after).toBeGreaterThan(0.3);
    expect(meterLevel(0.5, 0.01, 10000)).toBe(0.01);
    expect(meterLevel(0.5, 0.2, -5)).toBe(0.5);
  });
});
