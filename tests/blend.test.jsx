// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { glowStops, likelyFamilies } from '../src/genre/blend.js';
import { rankFamilies } from '../src/genre/scoring.js';
import { StyleGlow } from '../src/visual/StyleGlow.jsx';

afterEach(cleanup);
const likely = (scores) => likelyFamilies(rankFamilies(scores));

describe('likelyFamilies', () => {
  test('a clear answer keeps one colour, an unsure one shows every likely family', () => {
    expect(likely({ Techno: 0.6, Jazz: 0.05 }).map(({ id }) => id)).toEqual(['electronic']);
    expect(likely({ Techno: 0.3, 'Pop music': 0.28, Jazz: 0.02 }).map(({ id }) => id)).toEqual(['pop', 'electronic']);
    expect(likely({ Techno: 0.3, 'Pop music': 0.29, Jazz: 0.28, Opera: 0.27 })).toHaveLength(3);
  });

  test('two close guesses do not change sides, nor widths, when their scores cross', () => {
    expect(likely({ Techno: 0.3, 'Pop music': 0.29 })).toEqual(likely({ Techno: 0.29, 'Pop music': 0.3 }));
  });

  test('nothing heard, nothing shown', () => {
    expect(likely({})).toEqual([]);
    expect(likelyFamilies([])).toEqual([]);
  });
});

describe('glowStops', () => {
  test('always three stops from edge to edge, and a likelier family gets more room', () => {
    const [a, b, c] = [{ color: '#111111', weight: 3 }, { color: '#222222', weight: 1 }, { color: '#333333', weight: 4 }];
    expect(glowStops([a, b])).toEqual([{ color: '#111111', at: 0 }, { color: 'color-mix(in oklab, #111111, #222222)', at: 75 }, { color: '#222222', at: 100 }]);
    expect(glowStops([a, b, c])).toEqual([{ color: '#111111', at: 0 }, { color: '#222222', at: 44 }, { color: '#333333', at: 100 }]);
    expect(glowStops([a]).map(({ color }) => color)).toEqual(['#111111', '#111111', '#111111']);
    expect(glowStops([])).toEqual([]);
  });
});

describe('StyleGlow', () => {
  test('is on only while a style is known, and hidden from screen readers', () => {
    const { container, rerender } = render(<StyleGlow likely={null} />);
    const glow = container.firstChild;
    expect(glow.className).toBe('style-glow');
    expect(glow.getAttribute('aria-hidden')).toBe('true');
    rerender(<StyleGlow likely={likely({ Techno: 0.6 })} />);
    expect(glow.className).toBe('style-glow is-on');
    expect(glow.style.getPropertyValue('--glow-1')).toBe('#00c8ff');
  });
});
