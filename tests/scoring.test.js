import { describe, expect, test } from 'vitest';
import {
  DEFAULT_THRESHOLDS, pickScores, rankFamilies, rankGenres, sigmoid, smoothScores, summarize, toMusicFrame,
} from '../src/genre/scoring.js';

describe('sigmoid', () => {
  test('maps logits to probabilities', () => {
    expect(sigmoid(0)).toBe(0.5);
    expect(sigmoid(10)).toBeGreaterThan(0.9999);
    expect(sigmoid(-10)).toBeLessThan(0.0001);
  });
});

describe('pickScores', () => {
  test('keeps only wanted labels and applies sigmoid to each', () => {
    const id2label = { 0: 'Speech', 1: 'Music', 2: 'Techno' };
    const logits = new Float32Array([5, 0, 2]);
    const scores = pickScores(logits, id2label, ['Music', 'Techno']);
    expect(Object.keys(scores).sort()).toEqual(['Music', 'Techno']);
    expect(scores.Music).toBeCloseTo(0.5);
    expect(scores.Techno).toBeCloseTo(sigmoid(2));
  });
});

describe('smoothScores', () => {
  test('returns a copy of the first result', () => {
    const next = { Jazz: 0.4 };
    const out = smoothScores(null, next, 0.5);
    expect(out).toEqual(next);
    expect(out).not.toBe(next);
  });

  test('moves each score toward the new value without mutating inputs', () => {
    const previous = Object.freeze({ Jazz: 0.2 });
    const next = Object.freeze({ Jazz: 0.6, Blues: 0.3 });
    const out = smoothScores(previous, next, 0.5);
    expect(out.Jazz).toBeCloseTo(0.4);
    expect(out.Blues).toBe(0.3);
  });
});

describe('ranking', () => {
  const scores = { Music: 0.9, Techno: 0.5, 'House music': 0.4, Jazz: 0.1 };

  test('rankGenres sorts known genres by score and tags the family', () => {
    const ranked = rankGenres(scores);
    expect(ranked.map((g) => g.label)).toEqual(['Techno', 'House music', 'Jazz']);
    expect(ranked[0].familyId).toBe('electronic');
  });

  test('a family scores as its strongest genre, not the sum', () => {
    const [top] = rankFamilies(scores);
    expect(top.id).toBe('electronic');
    expect(top.score).toBe(0.5);
  });

  test('families with no scores get 0', () => {
    const families = rankFamilies({});
    expect(families.every((f) => f.score === 0)).toBe(true);
  });
});

describe('summarize', () => {
  test('reports no-music when the Music score is low', () => {
    expect(summarize({ Music: 0.1, Jazz: 0.6 }).state).toBe('no-music');
  });

  test('reports unclear when no genre passes the threshold', () => {
    expect(summarize({ Music: 0.9, Jazz: 0.02 }).state).toBe('unclear');
    expect(summarize({ Music: 0.9 }).state).toBe('unclear');
  });

  test('reports the top genre and family when music is clear', () => {
    const summary = summarize({ Music: 0.95, 'Heavy metal': 0.7, 'Rock music': 0.6, Jazz: 0.05 });
    expect(summary.state).toBe('music');
    expect(summary.topGenre.label).toBe('Heavy metal');
    expect(summary.topFamily.name).toBe('Rock');
  });

  // Rule from eval/reports/ambient_and_unclear.md: shown answers went from 66% to 75% right on 100 clips.
  test('reports unclear when the top family is less than 1.5x the runner-up family', () => {
    expect(summarize({ Music: 0.9, 'Rock music': 0.3, Jazz: 0.25 }).state).toBe('unclear');
    expect(summarize({ Music: 0.9, 'Rock music': 0.3, Jazz: 0.19 }).state).toBe('music'); // leads by 1.58x
  });

  test('compares families, so two genres of one family do not make it unclear', () => {
    expect(summarize({ Music: 0.9, 'Heavy metal': 0.3, 'Rock music': 0.29 }).state).toBe('music');
  });

  test('shows a low but clearly leading genre (cut-off lowered from 0.05 to 0.03)', () => {
    expect(summarize({ Music: 0.9, Jazz: 0.035 }).state).toBe('music');
    expect(summarize({ Music: 0.9, Jazz: 0.029 }).state).toBe('unclear');
  });

  test('accepts custom thresholds', () => {
    const strict = { ...DEFAULT_THRESHOLDS, genre: 0.8 };
    expect(summarize({ Music: 0.95, Jazz: 0.7 }, strict).state).toBe('unclear');
  });

  test('treats a missing Music score as 0', () => {
    expect(summarize({ Jazz: 0.7 }).music).toBe(0);
  });
});

describe('toMusicFrame', () => {
  test('builds the shared genre frame', () => {
    const summary = summarize({ Music: 0.9, Techno: 0.6, 'House music': 0.3 });
    expect(toMusicFrame(12, summary, 2)).toEqual({
      t: 12,
      isMusic: 0.9,
      genre: { top: 'Techno', family: 'Electronic', scores: { Techno: 0.6, 'House music': 0.3 } },
    });
  });

  test('leaves top and family empty when there is no clear music', () => {
    const frame = toMusicFrame(0, summarize({ Music: 0.1, Jazz: 0.5 }));
    expect(frame.genre.top).toBeNull();
    expect(frame.genre.family).toBeNull();
  });
});
