// Harte chord labels ("A", "D:min7", "E:7/3", "C:maj(*3)", "G:(1,5)", "N") as used by Isophonics,
// McGill Billboard and ChoCo, read into the pitch classes they sound and the nearest chord in the live
// detector's vocabulary (src/sound/harmony/chord.js). Pure; shared by the evaluation and the build scripts.
// Harte et al., "Symbolic representation of musical chords", ISMIR 2005.

const LETTERS = Object.freeze({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 });
const DEGREE_STEPS = Object.freeze({ 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11, 9: 14, 11: 17, 13: 21 });

// Intervals in semitones above the root for each shorthand in the Harte grammar.
const SHORTHANDS = Object.freeze({
  maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8],
  maj7: [0, 4, 7, 11], min7: [0, 3, 7, 10], 7: [0, 4, 7, 10], dim7: [0, 3, 6, 9], hdim7: [0, 3, 6, 10],
  minmaj7: [0, 3, 7, 11], maj6: [0, 4, 7, 9], min6: [0, 3, 7, 9],
  9: [0, 4, 7, 10, 14], maj9: [0, 4, 7, 11, 14], min9: [0, 3, 7, 10, 14],
  11: [0, 4, 7, 10, 14, 17], maj11: [0, 4, 7, 11, 14, 17], min11: [0, 3, 7, 10, 14, 17],
  13: [0, 4, 7, 10, 14, 21], maj13: [0, 4, 7, 11, 14, 21], min13: [0, 3, 7, 10, 14, 21],
  sus2: [0, 2, 7], sus4: [0, 5, 7], 5: [0, 7], 1: [0],
});

const wrap = (pc) => ((pc % 12) + 12) % 12;

/** Semitones for a Harte degree such as "3", "b7", "#9", "bb7"; null if malformed. */
export function degreeSemitones(text) {
  const match = /^([b#]*)(\d{1,2})$/.exec(text?.trim() ?? '');
  if (!match || !(match[2] in DEGREE_STEPS)) return null;
  const shift = [...match[1]].reduce((sum, sign) => sum + (sign === '#' ? 1 : -1), 0);
  return DEGREE_STEPS[match[2]] + shift;
}

function noteClass(text) {
  const match = /^([A-G])([b#]*)$/.exec(text);
  if (!match) return null;
  return wrap(LETTERS[match[1]] + [...match[2]].reduce((sum, sign) => sum + (sign === '#' ? 1 : -1), 0));
}

/**
 * The nearest live-vocabulary quality for a set of pitch classes above the root
 * ('major', 'minor', '7', 'maj7', 'm7', 'dim', 'aug', 'sus2', 'sus4', '5'), or null (a lone note).
 */
export function vocabularyQuality(pcs) {
  const has = (pc) => pcs.has(pc);
  if (has(4)) {
    if (has(10)) return '7';
    if (has(11)) return 'maj7';
    if (has(8) && !has(7)) return 'aug';
    return 'major';
  }
  if (has(3)) {
    if (has(6) && !has(7)) return 'dim';
    if (has(10)) return 'm7';
    return 'minor';
  }
  if (has(7)) {
    if (has(5)) return 'sus4';
    if (has(2)) return 'sus2';
    return '5';
  }
  return null;
}

/**
 * { root, quality, bass, intervals } for a Harte label, or null for no chord ("N", "X") and unreadable labels.
 * intervals are the sounding semitones above the root (with 9ths etc. kept above the octave, for voicing);
 * quality is the vocabulary chord (null when only a single note sounds); bass is a pitch class.
 */
export function parseHarte(label) {
  const match = /^([A-G][b#]*)(?::([^/(]*))?(?:\(([^)]*)\))?(?:\/(.+))?$/.exec(label?.trim() ?? '');
  if (!match) return null;
  const [, rootText, shorthandText, extraText, bassText] = match;
  const root = noteClass(rootText);
  if (root === null) return null;
  const shorthand = shorthandText === undefined ? (extraText === undefined ? 'maj' : '') : shorthandText;
  if (shorthand && !(shorthand in SHORTHANDS)) return null;
  const intervals = new Set(shorthand ? SHORTHANDS[shorthand] : []);
  for (const item of extraText ? extraText.split(',') : []) {
    const omit = item.trim().startsWith('*');
    const semitones = degreeSemitones(item.trim().replace(/^\*/, ''));
    if (semitones === null) return null;
    if (omit) {
      for (const value of [...intervals]) if (wrap(value) === wrap(semitones)) intervals.delete(value);
    } else {
      intervals.add(semitones);
    }
  }
  const bassSemitones = bassText === undefined ? 0 : degreeSemitones(bassText);
  if (bassSemitones === null) return null;
  const sorted = [...intervals].sort((a, b) => a - b);
  const quality = vocabularyQuality(new Set(sorted.map(wrap)));
  return { root, quality, bass: wrap(root + bassSemitones), intervals: Object.freeze(sorted) };
}
