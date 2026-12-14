import { chordRole } from '../harmony/theory.js';
import { decodeChord, encodeChord, progressionKey, UNKNOWN } from './degrees.js';
import data from './patterns.json' with { type: 'json' };

export const MAX_CONTEXT = 4;
const AXIS = progressionKey([0, 7, 9, 5].map((root) => encodeChord({ root, quality: root === 9 ? 'minor' : 'major' })).join(''));

export function rankCorpus(changes, key, model = data.model) {
  if (!key || changes.length === 0) return [];
  const recent = changes.slice(-MAX_CONTEXT).map((chord) => encodeChord(chord, key.tonic)).join('');
  for (let matched = recent.length; matched >= 1; matched -= 1) {
    const context = recent.slice(-matched);
    const counts = model[key.mode]?.[context] ?? (matched === 1 ? model.usual[context] : null);
    if (!counts) continue;
    const total = counts.reduce((sum, [, count]) => sum + count, 0);
    return counts.map(([degree, seen]) => ({
      ...decodeChord(degree, key.tonic), confidence: (seen / total) * (0.5 + matched / 8),
      basis: 'corpus', matched, seen,
    }));
  }
  return [];
}

export function findProgression(changes, key, loops = data.loops) {
  if (!key || changes.length < 4) return null;
  const recent = changes.slice(-4);
  const encoded = recent.map((chord) => encodeChord(chord, key.tonic)).join('');
  if (encoded.includes(UNKNOWN)) return null;
  const rotation = progressionKey(encoded);
  const entry = loops[key.mode]?.[rotation];
  if (!entry) return null;
  const [songCount, ...examples] = entry;
  return {
    degrees: recent.map((chord) => chordRole(chord, key).numeral),
    ...(key.mode === 'major' && rotation === AXIS ? { name: 'Axis progression' } : {}),
    songCount, examples: examples.map(([title, artist]) => ({ title, artist })),
  };
}
