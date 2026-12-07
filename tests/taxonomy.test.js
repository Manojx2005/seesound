import { describe, expect, test } from 'vitest';
import modelLabels from './fixtures/audioset-labels.json';
import { FAMILIES, GENRE_LABELS, MUSIC_LABEL, RELEVANT_LABELS, displayName, familyOf } from '../src/genre/taxonomy.js';

describe('taxonomy', () => {
  test('every label exists in the AST model label list', () => {
    const known = new Set(modelLabels);
    const missing = RELEVANT_LABELS.filter((label) => !known.has(label));
    expect(missing).toEqual([]);
  });

  test('each genre belongs to exactly one family', () => {
    expect(new Set(GENRE_LABELS).size).toBe(GENRE_LABELS.length);
  });

  test('families have an id, name and hex colour', () => {
    for (const family of FAMILIES) {
      expect(family.id).toMatch(/^[a-z]+$/);
      expect(family.name.length).toBeGreaterThan(0);
      expect(family.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  test('familyOf finds the family or returns null', () => {
    expect(familyOf('Techno').id).toBe('electronic');
    expect(familyOf('Heavy metal').name).toBe('Rock');
    expect(familyOf(MUSIC_LABEL)).toBeNull();
  });

  test('displayName drops a trailing "music"', () => {
    expect(displayName('Rock music')).toBe('Rock');
    expect(displayName('Music of Asia')).toBe('Music of Asia');
    expect(displayName('Jazz')).toBe('Jazz');
  });

  test('taxonomy is frozen', () => {
    expect(Object.isFrozen(FAMILIES)).toBe(true);
    expect(Object.isFrozen(FAMILIES[0].genres)).toBe(true);
  });
});
