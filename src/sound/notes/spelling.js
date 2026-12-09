const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LATIN = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
const KATAKANA = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ'];
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const FIFTHS = [0, 2, 4, -1, 1, 3, 5];
const MAJOR_TONICS = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
const MINOR_TONICS = [0, 7, 2, -3, 4, -1, 6, 1, 8, 3, -2, 5];
const SHARP = ['Di', 'Ri', 'Mi♯', 'Fi', 'Si', 'Li', 'Ti♯'];
const FLAT = ['Do♭', 'Ra', 'Me', 'Fa♭', 'Se', 'Le', 'Te'];
const DEGREE = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Ti'];
const SHARP_NAMES = [0, 7, 2, 9, 4, -1, 6, 1, 8, 3, 10, 5];
const mod = (n, by) => ((n % by) + by) % by;
const accidental = (shift) => shift < 0 ? '♭'.repeat(-shift) : '♯'.repeat(shift);
const CANDIDATES = LETTERS.flatMap((letter, index) => [-2, -1, 0, 1, 2].map((shift) => ({
  letter, index, shift, pc: mod(NATURAL[index] + shift, 12), fifth: FIFTHS[index] + 7 * shift,
})));
const byFifths = new Map(CANDIDATES.map((item) => [item.fifth, item]));

function tonicFifths(key) {
  if (!Number.isInteger(key?.tonic) || key.tonic < 0 || key.tonic > 11 || key.confidence < .05) return null;
  const labelled = /^([A-G])([♯♭]{0,2}) /.exec(key.label ?? '');
  if (labelled) {
    const candidate = CANDIDATES.find(({ letter, shift, pc }) =>
      letter === labelled[1] && accidental(shift) === labelled[2] && pc === key.tonic);
    if (candidate) return candidate.fifth;
  }
  return (key.mode === 'minor' ? MINOR_TONICS : MAJOR_TONICS)[key.tonic];
}

export function spellingConfidence(key) {
  return tonicFifths(key) === null ? .25 : Math.min(1, .65 + (key.confidence ?? 0));
}

function movableName(candidate, tonic) {
  const degree = mod(candidate.index - tonic.index, 7);
  const offset = mod(candidate.pc - tonic.pc - NATURAL[degree] + 6, 12) - 6;
  if (offset === 1) return SHARP[degree];
  if (offset === -1) return FLAT[degree];
  return DEGREE[degree] + accidental(offset);
}

/** The centre is the mean fifth position of the seven notes in the key signature. */
export function spellNote(midi, key, direction = 0) {
  const pc = mod(midi, 12);
  const fifth = tonicFifths(key);
  const center = fifth === null ? null : fifth + (key.mode === 'minor' ? -1 : 2);
  const chosen = center === null ? byFifths.get(SHARP_NAMES[pc]) : CANDIDATES.filter((item) => item.pc === pc)
    .sort((a, b) => Math.abs(a.fifth - center) - Math.abs(b.fifth - center)
      || (direction < 0 ? a.shift - b.shift : b.shift - a.shift))[0];
  const { index, shift } = chosen;
  const suffix = accidental(shift) + (Math.floor((midi - NATURAL[index] - shift) / 12) - 1);
  return {
    letter: chosen.letter + suffix,
    fixedDo: KATAKANA[index] + suffix,
    fixedDoLatin: LATIN[index] + suffix,
    movableDo: fifth === null ? null : movableName(chosen, byFifths.get(fifth)),
  };
}
