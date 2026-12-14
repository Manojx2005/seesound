import { harmonyColor } from '../harmony/colors.js';
import { chordId, chordRole, diatonicChords } from '../harmony/theory.js';
import { chordLabel } from '../harmony/chords.js';
import { alignSong } from '../progressions/alignment.js';
import { rankCorpus } from '../progressions/corpus.js';

const MAX_PATTERN = 8;
const THEORY_CONFIDENCE = 0.25;

// Tonic → IV, subdominant → V, dominant → I.
const USUAL_NEXT = Object.freeze({ tonic: 5, subdominant: 7, dominant: 0, outside: 0 });
const fromId = (id) => {
  const [root, quality] = id.split(':');
  return { root: Number(root), quality };
};

function fromPattern(ids) {
  const n = ids.length;
  for (let length = Math.min(MAX_PATTERN, n - 1); length >= 1; length -= 1) {
    const suffix = ids.slice(n - length).join('|');
    const counts = new Map();
    let total = 0;
    for (let end = length - 1; end < n - 1; end += 1) {
      if (ids.slice(end - length + 1, end + 1).join('|') !== suffix) continue;
      const follow = ids[end + 1];
      counts.set(follow, (counts.get(follow) ?? 0) + 1);
      total += 1;
    }
    if (!total) continue;
    return [...counts].sort((a, b) => b[1] - a[1]).map(([id, seen]) => ({
      ...fromId(id), confidence: (seen / total) * (0.4 + 0.2 * Math.min(length, 3)) * (seen > 1 ? 1 : 0.8),
      basis: 'pattern', matched: length, seen,
    }));
  }
  return [];
}

/** Existing functional guess followed by other triads in the target function, then I, IV and V. */
export function rankTheory(current, key) {
  const role = chordRole(current, key);
  if (!role) return [];
  const step = USUAL_NEXT[role.function];
  const first = { root: (key.tonic + step) % 12, quality: step === 7 ? 'major' : key.mode };
  if (chordId(first) === chordId(current)) return [];
  const target = chordRole(first, key).function;
  const related = diatonicChords(key).filter((chord) => chord.function === target);
  const primary = [0, 5, 7].map((degree) => ({ root: (key.tonic + degree) % 12, quality: degree === 7 ? 'major' : key.mode }));
  const ranked = new Map();
  for (const { root, quality } of [first, ...related, ...primary]) {
    const chord = { root, quality };
    if (chordId(chord) !== chordId(current)) ranked.set(chordId(chord), chord);
  }
  return [...ranked.values()].map((chord) => ({
    ...chord, confidence: THEORY_CONFIDENCE, basis: 'theory', matched: 0, seen: 0,
  }));
}

/** Shared ranking for the live prediction and the held-out evaluation. */
export function rankNext(changes, key, { songSequence, model, limit = 3 } = {}) {
  const current = changes.at(-1);
  if (!current) return [];
  const musicalKey = key ?? current.key ?? null;
  const aligned = songSequence ? alignSong(changes, songSequence.cover ?? songSequence) : null;
  const known = songSequence?.cover
    ? (aligned?.confidence === 1 && aligned.matched >= 6 ? { ...aligned, fromCover: true } : null)
    : aligned;
  const ranked = known ? [known] : fromPattern(changes.map(chordId));
  const add = (guesses) => {
    for (const guess of guesses) {
      if (ranked.length >= limit) break;
      if (!ranked.some((previous) => chordId(previous) === chordId(guess))) ranked.push(guess);
    }
  };
  if (ranked.length < limit && model !== null) add(rankCorpus(changes, musicalKey, model));
  if (ranked.length < limit) add(rankTheory(current, musicalKey));
  return ranked.slice(0, limit);
}

/** Most likely next chord, with its label, color, confidence and basis, or null. */
export function predictNext(changes, key = null, options = {}) {
  const [guess] = rankNext(changes, key, { ...options, limit: 1 });
  if (!guess) return null;
  const { root, quality } = guess;
  return { ...guess, label: chordLabel({ root, quality }), color: harmonyColor(root, quality) };
}
