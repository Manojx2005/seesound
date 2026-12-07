import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { JAPANESE_STYLES, familyForLabel, parseLabel, summarizeMaest } from '../src/maest/styles.js';

const labels = JSON.parse(readFileSync(new URL('./fixtures/maest-labels.json', import.meta.url), 'utf8'));

describe('MAEST labels', () => {
  test('the fixture has the 400 Discogs styles, including the Japanese ones', () => {
    expect(labels).toHaveLength(400);
    JAPANESE_STYLES.forEach((label) => expect(labels).toContain(label));
  });

  test('every music genre maps to a colour family', () => {
    const unmapped = labels.filter((l) => !l.startsWith('Non-Music') && !familyForLabel(l));
    expect(unmapped).toEqual([]);
    expect(familyForLabel('Non-Music---Field Recording')).toBeNull();
  });
});

describe('parseLabel and familyForLabel', () => {
  test('split genre and style, with style overrides', () => {
    expect(parseLabel('Electronic---Techno')).toEqual({ genre: 'Electronic', style: 'Techno' });
    expect(parseLabel('Odd')).toEqual({ genre: 'Odd', style: 'Odd' });
    expect(familyForLabel('Electronic---Techno').id).toBe('electronic');
    expect(familyForLabel('Electronic---Ambient').id).toBe('ambient');
    expect(familyForLabel('Hip Hop---Boom Bap').id).toBe('urban');
  });
});

describe('summarizeMaest', () => {
  const scores = {
    'Electronic---Techno': 0.62,
    'Electronic---House': 0.4,
    'Pop---J-pop': 0.22,
    'Pop---City Pop': 0.05,
    'Rock---Indie Rock': 0.08,
  };

  test('ranks styles, keeps only meaningful ones, and ranks genres by their best style', () => {
    const s = summarizeMaest(scores);
    expect(s.styles.map((x) => x.style)).toEqual(['Techno', 'House', 'J-pop']);
    expect(s.genres.map((g) => g.genre)).toEqual(['Electronic', 'Pop', 'Rock']);
    expect(s.genres[0]).toMatchObject({ score: 0.62, family: expect.objectContaining({ id: 'electronic' }) });
    expect(s.isMusic).toBe(true);
  });

  test('reports the strongest Japanese style', () => {
    expect(summarizeMaest(scores).japanese).toEqual({ label: 'J-pop', score: 0.22 });
    expect(summarizeMaest({ 'Rock---Punk': 0.5 }).japanese).toBeNull();
  });

  test('handles non-music and empty input', () => {
    expect(summarizeMaest({ 'Non-Music---Interview': 0.7, 'Pop---Ballad': 0.1 }).isMusic).toBe(false);
    expect(summarizeMaest({})).toMatchObject({ styles: [], genres: [], top: null, isMusic: false, japanese: null });
  });
});
