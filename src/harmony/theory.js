// What a chord means in its key, in the words a learner uses: Roman numeral, function
// (home / moving away / tension), how tense it feels, its notes and its short name. Pure.
import { PITCH_NAMES } from './chroma.js';
import { QUALITIES } from './chords.js';

export const SCALES = Object.freeze({ major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] });
const SHARP_PITCH_NAMES = Object.freeze(['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']);
const SHARP_MAJOR = new Set([7, 2, 9, 4, 11, 6]); // G, D, A, E, B, F♯
const SHARP_MINOR = new Set([4, 11, 6, 1, 8, 3]); // Em, Bm, F♯m, C♯m, G♯m, D♯m
const DIM_INTERVALS = Object.freeze([0, 3, 6]);
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

// Riemann's three functions per scale degree. Minor's VI behaves like the subdominant side, VII like the dominant.
const FUNCTIONS = Object.freeze({
  major: ['tonic', 'subdominant', 'tonic', 'subdominant', 'dominant', 'tonic', 'dominant'],
  minor: ['tonic', 'subdominant', 'tonic', 'subdominant', 'dominant', 'subdominant', 'dominant'],
});

/** How much a function pulls toward home: 0 = at rest, 1 = wants to resolve now. */
export const TENSION = Object.freeze({ tonic: 0.15, subdominant: 0.5, dominant: 0.9, outside: 0.7 });

/** Roots round the circle of fifths: neighbours share most notes. */
export const CIRCLE_OF_FIFTHS = Object.freeze([0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5]);

const interval = (from, to) => (to - from + 12) % 12;
const isDim = (chord) => chord?.kind === 'dim';
const sameChord = (a, b) => Boolean(a && b) && a.root === b.root && a.quality === b.quality && isDim(a) === isDim(b);
export const chordId = (chord) => `${chord.root}:${isDim(chord) ? 'dim' : chord.quality}`;

function usesSharps(key) {
  if (!key) return false;
  return key.mode === 'minor' ? SHARP_MINOR.has(key.tonic) : SHARP_MAJOR.has(key.tonic);
}

/** Pitch-class name using sharp spellings in sharp keys (e.g. A♯ in D major / B minor). */
export const pitchName = (pc, key = null) => (usesSharps(key) ? SHARP_PITCH_NAMES : PITCH_NAMES)[pc];

function resolveDisplayKey(chord, options) {
  if (options && typeof options === 'object' && !Array.isArray(options) && options.key) return options.key;
  return chord?.displayKey ?? null;
}

/** "C", "Am", "F♯m", "A♯dim": the name on a lead sheet. Safe to pass directly to Array.prototype.map. */
export function shortName(chord, options = null) {
  const name = pitchName(chord.root, resolveDisplayKey(chord, options));
  const suffix = isDim(chord) ? 'dim' : chord.quality === 'minor' ? 'm' : '';
  return `${name}${suffix}`;
}

/** "G major/B" → "G/B", "A minor" → "Am": as short as the chords everywhere else. */
export const shortLabel = (label) => label.replace(' major', '').replace(' minor', 'm');

const LETTERS = Object.freeze({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 });
const KEY_LABEL = /^([A-G])([♯♭#b]?) (major|minor)$/;

/** "F♯ minor" → { name: 'F♯', tonic: 6, mode: 'minor' }; null for anything that is not a key. */
export function parseKeyLabel(label) {
  const match = KEY_LABEL.exec(label ?? '');
  if (!match) return null;
  const [, letter, accidental, mode] = match;
  const shift = accidental === '' ? 0 : '♯#'.includes(accidental) ? 1 : -1;
  return { name: letter + accidental, tonic: interval(0, LETTERS[letter] + shift + 12), mode };
}

const chordSteps = (chord) => (isDim(chord) ? DIM_INTERVALS : QUALITIES[chord.quality]);

/** The chord's notes as pitch classes, root first. */
export const chordPitches = (chord) => chordSteps(chord).map((step) => (chord.root + step) % 12);

/** The chord's notes, root first: C major → ['C', 'E', 'G'], C♯dim → ['C♯', 'E', 'G']. */
export function chordTones(chord, options = null) {
  const key = resolveDisplayKey(chord, options);
  return chordPitches(chord).map((pitch) => pitchName(pitch, key));
}

function isInKey(chord, key) {
  const scale = SCALES[key.mode];
  const steps = chordSteps(chord);
  const fits = steps.every((step) => scale.includes(interval(key.tonic, chord.root + step)));
  // Minor keys borrow the major V from the harmonic minor scale (the raised leading note).
  const isHarmonicV = key.mode === 'minor' && !isDim(chord) && chord.quality === 'major' && interval(key.tonic, chord.root) === 7;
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
  const numeral = isDim(chord) ? `${base.toLowerCase()}°` : chord.quality === 'minor' ? base.toLowerCase() : base;
  return { numeral, degree, step };
}

/**
 * { numeral, function, tension, isDiatonic } for a chord in a key, or null without both.
 * function: 'tonic' | 'subdominant' | 'dominant' | 'outside' (borrowed or chromatic).
 */
export function chordRole(chord, key) {
  if (!chord || !key) return null;
  const { numeral, degree, step } = numeralFor(chord, key);
  if (isDim(chord)) {
    const isLeading = step === 11;
    return {
      numeral,
      function: isLeading ? 'dominant' : 'outside',
      tension: isLeading ? TENSION.dominant : 0.85,
      isDiatonic: isLeading,
    };
  }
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
