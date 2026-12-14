// Coloured light in haze: the chord's notes as stage beams and the fog they light. Pure.
// Colour comes from the app palette (Scriabin, src/harmony/colors.js), softened like a stage gel and made
// lighter for higher notes, as synesthetes report (pitch height → lightness).
import { SCRIABIN } from '../harmony/colors.js';
import { QUALITIES } from '../harmony/chords.js';
import { PITCH_NAMES } from '../harmony/chroma.js';

export const GEL = Object.freeze({ white: 0.35, perOctave: 0.12, max: 0.85 });
const LETTERS = 'CDEFGAB';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** Mix two '#rrggbb' colours: t = 0 → a, t = 1 → b. */
export function mixHex(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** A pitch class as stage light: its palette colour, softened, lighter for higher octaves. */
export const gelColor = (pc, octave = 4, palette = SCRIABIN) =>
  mixHex(palette[pc], '#ffffff', clamp(GEL.white + (octave - 4) * GEL.perOctave, 0, GEL.max));

/**
 * The chord as a learner reads it on a treble staff: root position, low to high, kept inside the staff
 * (roots C–E start in octave 5, F–B in octave 4). Each note: { pc, name: 'A4', letter, accidental, octave }.
 */
export function chordVoicing(chord) {
  if (!chord) return [];
  let octave = chord.root >= 5 ? 4 : 5;
  let previous = -1;
  const steps = chord.kind === 'dim' ? [0, 3, 6] : QUALITIES[chord.quality];
  return steps.map((step) => {
    const pc = (chord.root + step) % 12;
    if (previous >= 0 && pc < previous) octave += 1;
    previous = pc;
    const spelled = PITCH_NAMES[pc];
    return { pc, letter: spelled[0], accidental: spelled.slice(1), octave, name: `${spelled}${octave}` };
  });
}

/** Diatonic steps above B4 (the treble staff's middle line); accidentals sit on their letter's line. */
export const staffStep = ({ letter, octave }) => octave * 7 + LETTERS.indexOf(letter) - 34;

/**
 * One beam per chord note, in a 100 × 100 box. Lamps hang along the top-left two thirds, aimed down
 * across the stage; lower notes throw wider beams.
 */
export function beamsFor(chord) {
  return chordVoicing(chord).map((note, i, all) => {
    const spread = all.length > 1 ? i / (all.length - 1) : 0.5;
    const lamp = 10 + spread * 52;
    const aim = 16 + spread * 52;
    const half = 12 + (6 - note.octave) * 4;
    return {
      ...note,
      color: gelColor(note.pc, note.octave - 1),
      lamp,
      points: `${lamp},4 ${aim - half},86 ${aim + half},86`,
      opacity: clamp(0.62 + (note.octave - 4) * 0.08, 0.4, 0.85),
    };
  });
}

/** Fog where each beam crosses the air: one soft cloud per beam, in its colour. Positions in %. */
export const hazeFor = (beams) => beams.map((beam, i) => ({
  color: beam.color,
  x: 16 + (beams.length > 1 ? i / (beams.length - 1) : 0.5) * 52,
  y: 52 + (i % 2) * 8,
  delay: -i * 1.6,
}));

/** Right-hand stage beam: takes the live melody note's colour (with label), falling back to the key colour. */
export function rightBeamFor(melody, musicalKey) {
  if (melody) {
    return {
      color: gelColor(melody.pc, melody.octave),
      label: melody.letter + melody.accidental,
      isMelody: true,
    };
  }
  if (musicalKey) {
    return { color: gelColor(musicalKey.tonic, 4), label: null, isMelody: false };
  }
  return null;
}
