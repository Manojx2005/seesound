import { chordRole } from '../harmony/theory.js';
import { decodeChord, encodeChord, progressionKey, UNKNOWN } from './degrees.js';

/** The counted songs. corpusData.js puts them here; until then nothing is known of any song. */
let data = { model: {}, loops: {} };
export const setCorpus = (counted) => { data = counted; };

export const MAX_CONTEXT = 4;
const BACKOFF_PRIOR = 3; // Dirichlet smoothing weight from shorter context to damp tiny-sample 4-gram flukes
const AXIS = progressionKey([0, 7, 9, 5].map((root) => encodeChord({ root, quality: root === 9 ? 'minor' : 'major' })).join(''));

function countsAt(model, mode, context) {
  return model[mode]?.[context] ?? (context.length === 1 ? model.usual?.[context] : null);
}

function backoffProbs(model, mode, recent, below) {
  for (let len = below; len >= 1; len -= 1) {
    const counts = countsAt(model, mode, recent.slice(-len));
    if (!counts) continue;
    const total = counts.reduce((sum, [, count]) => sum + count, 0);
    return new Map(counts.map(([degree, seen]) => [degree, seen / total]));
  }
  return null;
}

export function rankCorpus(changes, key, model = data.model) {
  if (!key || changes.length === 0) return [];
  const recent = changes.slice(-MAX_CONTEXT).map((chord) => encodeChord(chord, key.tonic)).join('');
  for (let matched = recent.length; matched >= 1; matched -= 1) {
    const counts = countsAt(model, key.mode, recent.slice(-matched));
    if (!counts) continue;
    const total = counts.reduce((sum, [, count]) => sum + count, 0);
    const backoff = matched >= 2 ? backoffProbs(model, key.mode, recent, matched - 1) : null;
    const denom = backoff ? total + BACKOFF_PRIOR : total;
    return counts
      .map(([degree, seen]) => {
        const prob = backoff ? (seen + BACKOFF_PRIOR * (backoff.get(degree) ?? 0)) / denom : seen / total;
        return {
          ...decodeChord(degree, key.tonic),
          confidence: prob * (0.5 + matched / 8),
          basis: 'corpus',
          matched,
          seen,
        };
      })
      .sort((a, b) => b.confidence - a.confidence);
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
