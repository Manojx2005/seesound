import { PITCH_NAMES } from '../../harmony/chroma.js';
import { KEY_PROFILES } from '../../harmony/key.js';

// Mean-centred profile values from VanHandel et al., Connectionist Representations
// of Tonal Music, Table 5-2. Pearson correlation is invariant to their scaling.
const pair = (major, minor) => Object.freeze({ major: Object.freeze(major), minor: Object.freeze(minor) });

export const KEY_PROFILE_SETS = Object.freeze({
  'krumhansl-schmuckler': KEY_PROFILES,
  temperley: pair(
    [.442, -.330, .151, -.305, .355, .119, -.289, .405, -.280, .014, -.333, .052],
    [.423, -.308, .146, .313, -.348, .130, -.283, .463, .064, -.327, -.251, -.022],
  ),
  'albrecht-shanahan': pair(
    [.575, -.287, .103, -.287, .199, .040, -.250, .485, -.276, -.012, -.280, -.009],
    [.563, -.318, .086, .164, -.264, .082, -.293, .538, -.087, -.252, -.091, -.128],
  ),
});

export const DEFAULT_KEY_PROFILE = 'krumhansl-schmuckler';

function centredUnit(vector) {
  const mean = vector.reduce((sum, value) => sum + value, 0) / 12;
  const centred = Array.from(vector, (value) => value - mean);
  const norm = Math.hypot(...centred);
  return norm > 0 ? centred.map((value) => value / norm) : centred;
}

const TEMPLATES = Object.fromEntries(Object.entries(KEY_PROFILE_SETS).map(([id, profiles]) => [
  id, Object.entries(profiles).flatMap(([mode, vector]) => {
    const profile = centredUnit(vector);
    return PITCH_NAMES.map((_, tonic) => ({ tonic, mode, vector: Array.from({ length: 12 }, (__, pc) => profile[(pc - tonic + 12) % 12]) }));
  }),
]));

export function tonalKey(chroma, profile = DEFAULT_KEY_PROFILE) {
  const pattern = centredUnit(chroma);
  const bank = TEMPLATES[profile];
  if (!bank) throw new RangeError('Unknown key profile ' + profile);
  if (!pattern.some((value) => value !== 0)) return { key: null, clarity: null, mode: null };
  const ranked = bank.map(({ tonic, mode, vector }) => ({
    tonic, mode, score: pattern.reduce((sum, value, pc) => sum + value * vector[pc], 0),
  })).sort((a, b) => b.score - a.score);
  const [best, second] = ranked;
  const bestMajor = ranked.find(({ mode }) => mode === 'major').score;
  const bestMinor = ranked.find(({ mode }) => mode === 'minor').score;
  const gap = best.score - second.score;
  const clarity = Math.max(0, Math.min(1, best.score * (.35 + 2.2 * gap)));
  const key = best.score >= .50 ? {
    ...best, confidence: gap, profile, label: PITCH_NAMES[best.tonic] + ' ' + best.mode,
  } : null;
  return { key, clarity, mode: Math.max(-1, Math.min(1, (bestMajor - bestMinor) * 2)) };
}
