// Compares a score that was read with the notes behind it: for score_pages.mjs and score_photos.mjs.
import { writtenPitch } from '../src/score/capoSheet.js';

/** The notes of a part in the order they are played, as written: a page does not tell how an instrument sounds, only where 8va stands. */
export const notesOf = (part, isPage) => part.steps.flatMap(({ notes, measure, beat }) => notes.map((note) => ({ inBar: beat - part.measures[measure].beat, pitch: isPage ? note.midi : writtenPitch(note), staff: note.staff, measure, beat })))
  .sort((a, b) => a.staff - b.staff || a.beat - b.beat || a.pitch - b.pitch);

/** Which notes agree: the longest row of the same pitches in both. */
export function align(a, b) {
  const rows = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) rows[i][j] = a[i].pitch === b[j].pitch ? rows[i + 1][j + 1] + 1 : Math.max(rows[i + 1][j], rows[i][j + 1]);
  const pairs = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i].pitch === b[j].pitch) { pairs.push([i, j]); i += 1; j += 1; } else if (rows[i + 1][j] >= rows[i][j + 1]) i += 1; else j += 1;
  }
  return pairs;
}
