// Joins the systems of all pages into one score, in the shape readScore gives.
const LETTERS = 'CDEFGAB';
const IS_NAME = /^[^\p{Cc}\p{Co}]*\p{L}{2}[^\p{Cc}\p{Co}]*$/u; // not a bar number, nor text in a font without letters
const SEMITONES = [0, 2, 4, 5, 7, 9, 11];

/** systems: from readPage, of every page in order. Returns the parts. */
export function joinSystems(systems) {
  const full = systems.reduce((a, b) => (b.parts.length > a.parts.length ? b : a), { parts: [] }).parts;
  const placed = systems.map(({ parts }) => placeParts(parts, full));
  return full.map((_, index) => joinPart(placed.map((parts) => parts[index]).filter(Boolean)));
}

/** A system leaves out parts that rest. Where the number of staves tells which ones are there, they are put in their places. */
function placeParts(parts, full) {
  if (parts.length === full.length) return parts;
  const ways = [];
  const search = (from, places) => {
    if (places.length === parts.length) { ways.push(places); return; }
    for (let i = from; i < full.length; i += 1) if (full[i].clefs.length === parts[places.length].clefs.length) search(i + 1, [...places, i]);
  };
  if (full.length <= 12) search(0, []);
  if (ways.length !== 1) return parts;
  return full.map((_, index) => parts[ways[0].indexOf(index)] ?? null);
}

function joinPart(lines) {
  const measures = [{ beat: 0, label: '1' }];
  const steps = [];
  const chords = [];
  let beat = 0;
  let waiting = []; // notes a line break holds over
  for (const { columns, bars, held, cut, names = [] } of lines) {
    const heldNotes = new Map(held.map(([from, to]) => [to, from]));
    let bar = 0;
    const nextMeasure = () => measures.push({ beat, label: String(measures.length + 1) });
    let named = 0;
    columns.forEach((column, i) => {
      // A name stands over the note it begins with, or a little before it.
      while (named < names.length && names[named].x < (column.x + (columns[i + 1]?.x ?? Infinity)) / 2) { chords.push({ beat, chord: names[named].chord }); named += 1; }
      while (bar < bars.length && bars[bar] < column.x) { if (steps.at(-1)?.measure === measures.length - 1 || bar > 0 || i > 0) nextMeasure(); bar += 1; }
      const notes = [];
      for (const head of column.notes) {
        if (head.isSmall) continue;
        const from = heldNotes.get(head) ?? (i === 0 && cut.end.includes(head) ? waiting.find((note) => note.diatonic === head.diatonic && note.staffIndex === head.staffIndex) : null);
        if (from && !head.isMarked) head.alter = from.alter;
        if (from?.written && from.alter === head.alter) { from.written.beats += head.beats; head.written = from.written; continue; }
        const letter = ((head.diatonic % 7) + 7) % 7;
        const note = { midi: 12 * (Math.floor(head.diatonic / 7) + 1 + head.octave) + SEMITONES[letter] + head.alter, diatonic: head.diatonic, letter: LETTERS[letter], alter: head.alter, staff: head.staffIndex, beats: head.beats };
        head.written = note;
        if (!notes.some(({ midi }) => midi === note.midi)) notes.push(note);
      }
      if (notes.length) steps.push({ beat, measure: measures.length - 1, notes });
      if (column.notes.some(({ isSmall }) => !isSmall)) beat += Math.min(...column.notes.map(({ beats }) => beats));
    });
    if (bar < bars.length) nextMeasure();
    waiting = cut.start;
  }
  if (measures.length > 1 && steps.at(-1)?.measure < measures.length - 1) measures.length = steps.at(-1).measure + 1;
  return { name: lines.map(({ label }) => label).find((label) => IS_NAME.test(label)) ?? null, clefs: lines[0]?.clefs ?? [], measures, steps, chords };
}
