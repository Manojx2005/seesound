import { describe, expect, test } from 'vitest';
import {
  JAPANESE_THRESHOLD, STYLE_PROMPTS, japaneseSummary, loadStyleVectors, scoreStyles, unit,
} from '../src/style/styles.js';

// Tiny 3-d stand-ins for CLAP embeddings.
const vectors = [
  { id: 'anime', group: 'japanese', label: 'Anime song', vector: unit([1, 0, 0]) },
  { id: 'enka', group: 'japanese', label: 'Enka', vector: unit([0.8, 0.6, 0]) },
  { id: 'edm', group: 'contrast', label: 'Electronic', vector: unit([0, 0, 1]) },
];

describe('prompts', () => {
  test('ids are unique and both groups exist', () => {
    const ids = STYLE_PROMPTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(STYLE_PROMPTS.some((p) => p.group === 'japanese')).toBe(true);
    expect(STYLE_PROMPTS.some((p) => p.group === 'contrast')).toBe(true);
  });
});

describe('unit', () => {
  test('normalises length and leaves a zero vector at zero', () => {
    expect(unit([3, 4])).toEqual([0.6, 0.8]);
    expect(unit([0, 0])).toEqual([0, 0]);
  });
});

describe('scoreStyles', () => {
  test('audio close to a Japanese prompt scores as Japanese', () => {
    const { probs, japanese } = scoreStyles([0.95, 0.1, 0.05], vectors);
    expect(probs.anime).toBeGreaterThan(probs.edm);
    expect(japanese).toBeGreaterThan(0.9);
    expect(Object.values(probs).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  test('audio close to a contrast prompt does not', () => {
    expect(scoreStyles(new Float32Array([0, 0.1, 1]), vectors).japanese).toBeLessThan(0.1);
  });

  test('a lower scale gives softer probabilities', () => {
    const sharp = scoreStyles([1, 0, 0], vectors, 30).probs.anime;
    const soft = scoreStyles([1, 0, 0], vectors, 2).probs.anime;
    expect(sharp).toBeGreaterThan(soft);
  });
});

describe('japaneseSummary', () => {
  test('ranks Japanese styles by their share of the Japanese total', () => {
    const summary = japaneseSummary({ anime: 0.6, enka: 0.2, edm: 0.2 }, vectors);
    expect(summary.isJapanese).toBe(true);
    expect(summary.japanese).toBeCloseTo(0.8);
    expect(summary.top).toMatchObject({ id: 'anime', label: 'Anime song' });
    expect(summary.top.share).toBeCloseTo(0.75);
  });

  test('below the threshold it is not Japanese, and empty input is safe', () => {
    expect(japaneseSummary({ anime: 0.1, enka: 0.1, edm: 0.8 }, vectors).isJapanese).toBe(false);
    const empty = japaneseSummary({}, vectors);
    expect(empty.japanese).toBe(0);
    expect(empty.top.share).toBe(0);
    expect(japaneseSummary({}, []).top).toBeNull();
    expect(JAPANESE_THRESHOLD).toBeGreaterThan(0);
  });
});

describe('loadStyleVectors', () => {
  test('keeps known prompts in prompt order with unit vectors', () => {
    const stored = { prompts: [{ id: 'edm', embedding: [0, 0, 2] }, { id: 'anime', embedding: [2, 0, 0] }, { id: 'gone', embedding: [1, 1, 1] }] };
    const loaded = loadStyleVectors(stored);
    expect(loaded.map((v) => v.id)).toEqual(['anime', 'edm']);
    expect(loaded[0]).toMatchObject({ group: 'japanese', label: 'Anime song', vector: [1, 0, 0] });
  });
});
