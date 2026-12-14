import { harmonyColor } from '../harmony/colors.js';
import { chordId, chordRole, diatonicChords } from '../harmony/theory.js';
import { chordLabel } from '../harmony/chords.js';
import { alignSong } from '../progressions/alignment.js';
import { rankCorpus } from '../progressions/corpus.js';

const MAX_PATTERN = 8;
const THEORY_CONFIDENCE = 0.25;
const DIM_RESOLUTION_CONFIDENCE = 0.68;
const RECENCY_DECAY = 0.92;

// Tonic → IV, subdominant → V, dominant → I.
const USUAL_NEXT = Object.freeze({ tonic: 5, subdominant: 7, dominant: 0, outside: 0 });
const fromId = (id) => {
  const [root, quality] = id.split(':');
  return quality === 'dim'
    ? { root: Number(root), quality: 'minor', kind: 'dim' }
    : { root: Number(root), quality };
};

function fromPattern(ids) {
  const n = ids.length;
  for (let length = Math.min(MAX_PATTERN, n - 1); length >= 1; length -= 1) {
    const suffix = ids.slice(n - length).join('|');
    const weights = new Map();
    const counts = new Map();
    let totalWeight = 0;
    for (let end = length - 1; end < n - 1; end += 1) {
      if (ids.slice(end - length + 1, end + 1).join('|') !== suffix) continue;
      const follow = ids[end + 1];
      const weight = RECENCY_DECAY ** ((n - 2) - end);
      weights.set(follow, (weights.get(follow) ?? 0) + weight);
      counts.set(follow, (counts.get(follow) ?? 0) + 1);
      totalWeight += weight;
    }
    if (!totalWeight) continue;
    return [...weights].sort((a, b) => b[1] - a[1]).map(([id, weight]) => {
      const seen = counts.get(id);
      return {
        ...fromId(id),
        confidence: (weight / totalWeight) * (0.4 + 0.2 * Math.min(length, 3)) * (seen > 1 ? 1 : 0.8),
        basis: 'pattern',
        matched: length,
        seen,
      };
    });
  }
  return [];
}

function diminishedResolution(current, key) {
  const targetRoot = (current.root + 1) % 12;
  const diatonic = key ? diatonicChords(key).find((c) => c.root === targetRoot) : null;
  const quality = diatonic?.quality ?? 'minor';
  return { root: targetRoot, quality, confidence: DIM_RESOLUTION_CONFIDENCE, basis: 'theory', matched: 0, seen: 0 };
}

function secondaryDominantTarget(current, key) {
  const targetRoot = (current.root + 5) % 12;
  const diatonic = diatonicChords(key).find((c) => c.root === targetRoot);
  return diatonic ? { root: diatonic.root, quality: diatonic.quality } : null;
}

/** Existing functional guess followed by secondary-dominant / diminished resolutions and I, IV, V. */
export function rankTheory(current, key) {
  if (current?.kind === 'dim') {
    const resolved = diminishedResolution(current, key);
    if (!key) return [resolved];
    const primary = [0, 5, 7].map((degree) => ({ root: (key.tonic + degree) % 12, quality: degree === 7 ? 'major' : key.mode }));
    const extra = primary
      .filter((c) => chordId(c) !== chordId(resolved) && chordId(c) !== chordId(current))
      .map((c) => ({ ...c, confidence: THEORY_CONFIDENCE, basis: 'theory', matched: 0, seen: 0 }));
    return [resolved, ...extra];
  }
  const role = chordRole(current, key);
  if (!role) return [];
  const step = USUAL_NEXT[role.function];
  const secondary = role.function === 'outside' && current.quality === 'major' ? secondaryDominantTarget(current, key) : null;
  const first = secondary ?? { root: (key.tonic + step) % 12, quality: step === 7 ? 'major' : key.mode };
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

/** Fuse a weak 1-chord repeat with a multi-chord corpus match so section transitions follow the corpus. */
function fuseWeakPattern(pattern, corpus) {
  const scores = new Map();
  const byId = new Map();
  const patternIds = new Map(pattern.map((g) => [chordId(g), g]));
  for (const g of corpus) {
    const id = chordId(g);
    scores.set(id, g.confidence);
    byId.set(id, g);
  }
  for (const g of pattern) {
    const id = chordId(g);
    scores.set(id, (scores.get(id) ?? 0) + g.confidence * 0.55);
    byId.set(id, g); // preserve pattern attribution when pattern agrees with or beats corpus
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => patternIds.get(id) ?? byId.get(id));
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
  const pattern = known ? [] : fromPattern(changes.map(chordId));
  const corpus = !known && model !== null ? rankCorpus(changes, musicalKey, model) : [];

  const patternMatched = pattern[0]?.matched ?? 0;
  const corpusMatched = corpus[0]?.matched ?? 0;
  const shouldFuse = (patternMatched === 1 && corpusMatched >= 2)
    || (patternMatched === 2 && corpusMatched >= 4);

  let ranked;
  if (known) ranked = [known];
  else if (current.kind === 'dim' && patternMatched < 2) ranked = [...rankTheory(current, musicalKey)];
  else if (shouldFuse) ranked = fuseWeakPattern(pattern, corpus);
  else ranked = [...pattern];

  const add = (guesses) => {
    for (const guess of guesses) {
      if (ranked.length >= limit) break;
      if (!ranked.some((previous) => chordId(previous) === chordId(guess))) ranked.push(guess);
    }
  };
  if (ranked.length < limit) add(pattern);
  if (ranked.length < limit) add(corpus);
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
