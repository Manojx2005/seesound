// What a strum says about the step to be played. `chord` is that step's three pitch classes, `strum` comes from strumReader.js.
const LIKELY = 0.5; // the drawn chord may be this much less likely than the first: through a phone major and minor are close
const SURE = 0.4; // below it another chord is not named

const NO_CHORD = 0.15; // one string: the model says "no chord" more surely than this, which it never does of a strum

const mod12 = (pitch) => ((Math.round(pitch) % 12) + 12) % 12;
const THIRD = { major: 4, minor: 3, dim: 3 };
const pitchClassesOf = ({ root, quality }) => [root, mod12(root + THIRD[quality]), mod12(root + (quality === 'dim' ? 6 : 7))];
const isSame = (chord, pitchClasses) => pitchClassesOf(chord).every((pc) => pitchClasses.includes(pc));

/** Whether several strings were struck and not one. */
export const isStrumOfMany = ({ chords }) => (chords.find(({ chord }) => !chord)?.share ?? 0) < NO_CHORD;

/** The one string that was struck, or null: over strings that still ring, the whole sound may be a chord all the same. */
export const struckAlone = ({ notes }) => (notes.length === 1 ? notes[0].pitch : null);

/** 'right', 'unclear', or the chord that was played instead: { root, quality }. */
export function judgeStrum({ chords }, chord) {
  const [first] = chords;
  const drawn = chords.find((item) => item.chord && isSame(item.chord, chord));
  const sharesRoot = first.chord && drawn && first.chord.root === drawn.chord.root;
  if (drawn && (drawn === first || (sharesRoot && drawn.share >= first.share * LIKELY))) return 'right';
  const isClear = first.chord && first.chord.quality !== 'dim' && first.share >= SURE;
  return isClear ? { root: first.chord.root, quality: first.chord.quality } : 'unclear';
}
