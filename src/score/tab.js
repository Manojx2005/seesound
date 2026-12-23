// Tablature beside or instead of notes. It writes the same music a second time, so it is no second hand: it only says where
// each note is played.
export const GUITAR_CLEF = Object.freeze({ sign: 'G', base: 23 }); // a treble clef with an 8 below: written where a guitar sounds

const idOf = (note, beat) => Math.round(beat * 960) + ':' + note.midi;

/**
 * found: [[note, beat, tie, measure]] of all staves. tabs: the staves that are tablature. count: how many staves there are.
 * Returns { notes: the same without those that only repeat, staves: which staves are left }; the notes' staves are numbered anew.
 */
export function joinTab(found, tabs, count) {
  const all = Array.from({ length: count }, (_, i) => i);
  const written = all.filter((staff) => !tabs.has(staff));
  const hasNotes = found.some(([note]) => !tabs.has(note.staff));
  const staves = !tabs.size ? all : hasNotes ? written : [Math.min(...tabs)];
  const places = new Map(found.filter(([note]) => tabs.has(note.staff) && note.place).map(([note, beat]) => [idOf(note, beat), note.place]));
  const kept = found.filter(([note]) => !tabs.has(note.staff) || !hasNotes);
  return {
    staves,
    notes: kept.map(([note, beat, ...rest]) => {
      const place = note.place ?? places.get(idOf(note, beat));
      return [{ ...note, staff: Math.max(0, staves.indexOf(note.staff)), ...(place ? { place } : {}) }, beat, ...rest];
    }),
  };
}
