// "Which chord comes next?" for live music, where the future is unknown. Pure.
// 1. Pattern: songs repeat their progressions, so find the longest recent run of chords that
//    happened before and see what followed it then.
// 2. Theory: with no pattern yet, suggest the usual move for the current chord's function.
import { harmonyColor } from '../harmony/colors.js';
import { chordId, chordRole } from '../harmony/theory.js';
import { chordLabel } from '../harmony/chords.js';

const MAX_PATTERN = 8; // chords compared at most
const THEORY_CONFIDENCE = 0.25; // a textbook guess is only a hint

// Where each function usually goes next, as steps above the key's tonic: tonic → IV, subdominant → V, dominant → I.
const USUAL_NEXT = Object.freeze({ tonic: 5, subdominant: 7, dominant: 0, outside: 0 });

const toChord = (root, quality) => ({ root, quality, label: chordLabel({ root, quality }), color: harmonyColor(root, quality) });

/** Most frequent value and its share of the votes. */
function vote(ids) {
  const counts = new Map();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  const [best, votes] = [...counts].sort((a, b) => b[1] - a[1])[0];
  return { id: best, votes, share: votes / ids.length };
}

function fromPattern(ids) {
  const n = ids.length;
  for (let length = Math.min(MAX_PATTERN, n - 1); length >= 1; length -= 1) {
    const suffix = ids.slice(n - length).join('|');
    const followers = [];
    for (let end = length - 1; end < n - 1; end += 1) {
      if (ids.slice(end - length + 1, end + 1).join('|') === suffix) followers.push(ids[end + 1]);
    }
    if (followers.length === 0) continue;
    const { id, votes, share } = vote(followers);
    // Longer matches and more repeats make a stronger prediction.
    const confidence = Math.min(1, share * (0.4 + 0.2 * Math.min(length, 3)) * (votes > 1 ? 1 : 0.8));
    return { id, confidence, basis: 'pattern', matched: length, seen: votes };
  }
  return null;
}

function fromTheory(current, key) {
  const role = chordRole(current, key);
  if (!role) return null;
  const root = (key.tonic + USUAL_NEXT[role.function]) % 12;
  // The dominant is major even in minor keys; the others follow the key's mode.
  const quality = USUAL_NEXT[role.function] === 7 ? 'major' : key.mode;
  if (root === current.root && quality === current.quality) return null;
  return { id: chordId({ root, quality }), confidence: THEORY_CONFIDENCE, basis: 'theory', matched: 0, seen: 0 };
}

/**
 * Likely next chord after a list of confirmed changes ({ root, quality, ... }, oldest first):
 * { root, quality, label, color, confidence 0–1, basis: 'pattern' | 'theory', matched, seen }, or null.
 */
export function predictNext(changes, key = null) {
  const current = changes.at(-1);
  if (!current) return null;
  const guess = fromPattern(changes.map(chordId)) ?? fromTheory(current, key ?? current.key ?? null);
  if (!guess) return null;
  const [root, quality] = guess.id.split(':');
  return { ...toChord(Number(root), quality), confidence: guess.confidence, basis: guess.basis, matched: guess.matched, seen: guess.seen };
}
