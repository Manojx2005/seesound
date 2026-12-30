// Where everything on the staff goes, in units of a tenth of a staff space: y grows downwards, and 0 is the top staff's
// bottom line. Every sharp and flat is written at its note, so nothing depends on a key signature that has scrolled away.
export const SPACE = 10;
const STAFF_HEIGHT = 4 * SPACE;
const STEP_GAP = Object.freeze({ least: 34, perBeat: 12, most: 78 });
const BAR_ROOM = 16;
const MARGIN = 26; // above and below the outermost note or line, for stems
const STAFF_GAP = 34;
const CHORD_ROOM = 20; // a line of chord names above everything

export const heightOf = (note, base) => -(note.diatonic - base) * SPACE / 2;

/** Ledger lines from the staff out to a note, as heights within its staff. */
export function ledgers(y) {
  const lines = [];
  for (let line = SPACE; line <= y; line += SPACE) lines.push(line);
  for (let line = -STAFF_HEIGHT - SPACE; line >= y; line -= SPACE) lines.push(line);
  return lines;
}

/** staff: null for the whole part, or the one staff being played. steps: from stepsOf(part, staff). */
export function layoutStaff(part, steps, staff = null) {
  const shown = staff === null ? part.clefs.map((_, i) => i) : [staff];
  const reach = shown.map((index) => {
    const base = part.clefs[index].base;
    const ys = steps.flatMap(({ notes }) => notes.filter((note) => note.staff === index).map((note) => heightOf(note, base)));
    return { index, base, sign: part.clefs[index].sign, top: Math.min(-STAFF_HEIGHT, ...ys), bottom: Math.max(0, ...ys) };
  });
  let floor = 0;
  const staves = reach.map(({ index, base, sign, top, bottom }, i) => {
    const y = i === 0 ? 0 : floor + STAFF_GAP - top;
    floor = y + bottom;
    return { index, base, sign, y };
  });
  const top = reach[0].top - MARGIN - CHORD_ROOM;
  const staffOf = new Map(staves.map((item) => [item.index, item]));

  let x = 0;
  const columns = steps.map((step, i) => {
    const before = steps[i - 1];
    const isNewBar = Boolean(before) && before.measure !== step.measure;
    if (before) x += Math.min(STEP_GAP.most, STEP_GAP.least + STEP_GAP.perBeat * (step.beat - before.beat)) + (isNewBar ? BAR_ROOM : 0);
    const notes = step.notes.filter((note) => staffOf.has(note.staff)).sort((a, b) => a.diatonic - b.diatonic).map((note, k, all) => {
      const { base, y } = staffOf.get(note.staff);
      const own = heightOf(note, base);
      const isShifted = k > 0 && all[k - 1].staff === note.staff && note.diatonic - all[k - 1].diatonic === 1; // a second: side by side
      return { ...note, y: y + own, dx: isShifted ? 12 : 0, ledgers: ledgers(own).map((line) => y + line) };
    });
    return { x, bar: isNewBar ? x - (STEP_GAP.least + BAR_ROOM) / 2 : null, notes };
  });
  return { staves, columns, top, height: floor + MARGIN - top, bottom: staves.at(-1).y };
}

const QUARTER_TRIPLET = 2 / 3;
const NEAR = 0.02;
const isNear = (a, b) => Math.abs(a - b) < NEAR;

/** How many flags a note's stem has: none from a quarter note on, or when its length is not known. */
export function flagsOf(beats) {
  if (!(beats > 0) || beats >= 1 - NEAR || isNear(beats, QUARTER_TRIPLET)) return 0;
  if (isNear(beats, 0.375)) return 2; // a dotted sixteenth
  return beats > 0.3 ? 1 : beats > 0.15 ? 2 : 3;
}

/** One stem per staff for a column: up when its notes sit low on the staff. */
export function stemsOf(column, staves) {
  return staves.flatMap(({ index, y }) => {
    const notes = column.notes.filter((note) => note.staff === index && note.beats < 4);
    if (!notes.length) return [];
    const ys = notes.map((note) => note.y);
    const isUp = (Math.max(...ys) + Math.min(...ys)) / 2 > y - STAFF_HEIGHT / 2;
    const x = column.x + (isUp ? 6 : -6);
    const flags = Math.max(...notes.map(({ beats }) => flagsOf(beats)));
    return [{ x, from: isUp ? Math.max(...ys) : Math.min(...ys), to: isUp ? Math.min(...ys) - 32 : Math.max(...ys) + 32, flags }];
  });
}

/** Clefs, drawn as strokes around the line they name (y = 0 there). */
export const CLEFS = Object.freeze({
  G: { line: 1, d: 'M1 4C-5 4-7-6 1-8C10-9 13 4 6 9C-2 14-13 8-12-3C-11-15 6-22 6-36C6-44 1-45-1-38C-4-28 4 0 5 16C6 26-5 27-6 20', dots: [[-5, 20]] },
  F: { line: 3, d: 'M-9-1C-9-13 9-13 9 2C9 13 0 21-10 25', dots: [[-7, 0], [15, -5], [15, 5]] },
  C: { line: 2, d: 'M-10-20V20M-5-20V20M-5 0C3 0 1-7 3-7M-5 0C3 0 1 7 3 7M1-15C3-21 11-21 11-13C11-5 5-4 3-7M1 15C3 21 11 21 11 13C11 5 5 4 3 7', dots: [] },
});

/** Which line of the staff a clef names, from where it puts notes (a tenor clef sits on the fourth line, not the third). */
export function clefHeight({ sign, base }) {
  const named = { G: 4, F: 3, C: 0 }[sign];
  return -((((named - base) % 7) + 7) % 7) * SPACE / 2;
}
