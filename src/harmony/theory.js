// What a chord means in its key, in the words a learner uses: Roman numeral, function
// (home / moving away / tension), how tense it feels, its notes and its short name. Pure.
import { PITCH_NAMES } from './chroma.js';
import { QUALITIES } from './chords.js';

export const SCALES = Object.freeze({ major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] });
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

// Riemann's three functions per scale degree. Minor's VI behaves like the subdominant side, VII like the dominant.
const FUNCTIONS = Object.freeze({
  major: ['tonic', 'subdominant', 'tonic', 'subdominant', 'dominant', 'tonic', 'dominant'],
  minor: ['tonic', 'subdominant', 'tonic', 'subdominant', 'dominant', 'subdominant', 'dominant'],
});

/** How much a function pulls toward home: 0 = at rest, 1 = wants to resolve now. */
export const TENSION = Object.freeze({ tonic: 0.15, subdominant: 0.5, dominant: 0.9, outside: 0.7 });

/** Roots round the circle of fifths: neighbours share most notes (and Scriabin's colours follow it). */
export const CIRCLE_OF_FIFTHS = Object.freeze([0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5]);

const interval = (from, to) => (to - from + 12) % 12;
const sameChord = (a, b) => Boolean(a && b) && a.root === b.root && a.quality === b.quality;
export const chordId = ({ root, quality }) => `${root}:${quality}`;

/** "C", "Am", "F♯m": the name on a lead sheet. */
export const shortName = ({ root, quality }) => `${PITCH_NAMES[root]}${quality === 'minor' ? 'm' : ''}`;

/** The chord's notes, root first: C major → ['C', 'E', 'G']. */
export const chordTones = ({ root, quality }) => QUALITIES[quality].map((step) => PITCH_NAMES[(root + step) % 12]);

function isInKey(chord, key) {
  const scale = SCALES[key.mode];
  const fits = QUALITIES[chord.quality].every((step) => scale.includes(interval(key.tonic, chord.root + step)));
  // Minor keys borrow the major V from the harmonic minor scale (the raised leading note).
  const isHarmonicV = key.mode === 'minor' && chord.quality === 'major' && interval(key.tonic, chord.root) === 7;
  return fits || isHarmonicV;
}

/** Numeral for a chord's root against the key: upper case major, lower case minor, ♭ for roots outside the scale. */
function numeralFor(chord, key) {
  const step = interval(key.tonic, chord.root);
  const scale = SCALES[key.mode];
  const degree = scale.indexOf(step);
  // Outside the key's scale: name it against the major scale, flattening when it falls between two degrees.
  const major = SCALES.major.indexOf(step);
  const outside = major >= 0 ? NUMERALS[major] : `♭${NUMERALS[SCALES.major.indexOf(step + 1)]}`;
  const base = degree >= 0 ? NUMERALS[degree] : outside;
  return { numeral: chord.quality === 'minor' ? base.toLowerCase() : base, degree };
}

/**
 * { numeral, function, tension, isDiatonic } for a chord in a key, or null without both.
 * function: 'tonic' | 'subdominant' | 'dominant' | 'outside' (borrowed or chromatic).
 */
export function chordRole(chord, key) {
  if (!chord || !key) return null;
  const { numeral, degree } = numeralFor(chord, key);
  const isDiatonic = isInKey(chord, key);
  const role = isDiatonic && degree >= 0 ? FUNCTIONS[key.mode][degree] : 'outside';
  return { numeral, function: role, tension: TENSION[role], isDiatonic };
}

/** The major and minor triads that belong to a key, with their numerals (diminished ones are left out). */
export function diatonicChords(key) {
  if (!key) return [];
  return SCALES[key.mode].flatMap((step) => {
    const root = (key.tonic + step) % 12;
    return ['major', 'minor']
      .map((quality) => ({ root, quality }))
      .filter((chord) => isInKey(chord, key))
      .map((chord) => ({ ...chord, ...chordRole(chord, key) }));
  });
}

export { sameChord };
