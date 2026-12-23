import { transposeChord } from '../learn/capo.js';
import { isOpenChord } from '../learn/shapes.js';

const HIGHEST = 7; // farther up the frets are too narrow to hold a chord
const FRET = 0.01; // of two that are as easy, the lower one
const LAST_BEATS = 4;

/** The capo with which the most of a song is played on open chords. chords: as written, [{ beat, chord }]. */
export function easiestCapo(chords) {
  const beatsOf = (i) => (chords[i + 1]?.beat ?? chords[i].beat + LAST_BEATS) - chords[i].beat;
  const total = chords.reduce((sum, _, i) => sum + beatsOf(i), 0);
  const costOf = (frets) => frets * FRET + chords.reduce((sum, { chord }, i) => sum + (chord && !isOpenChord(transposeChord(chord, frets)) ? beatsOf(i) : 0), 0) / total;
  return Array.from({ length: HIGHEST + 1 }, (_, frets) => frets).reduce((best, frets) => (costOf(frets) < costOf(best) ? frets : best), 0);
}
