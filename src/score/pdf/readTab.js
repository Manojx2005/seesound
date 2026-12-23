// Tablature on a page: six lines, one for each string, with the frets as numbers. Under a staff it says where the staff's
// notes are played; beside another part's staff, or alone, it is a part of its own.
import { GUITAR_TUNING } from '../../learn/shapes.js';
import { spellNote } from '../../sound/notes/spelling.js';
import { GUITAR_CLEF } from '../tab.js';

const LETTERS = 'CDEFGAB';
const LAST_FRET = 24;
const BASELINE = 0.36; // of the text's size: from the foot of a number to its middle
const ON_LINE = 0.3; // of the space between two lines
const TOGETHER = 1.2; // spaces: numbers this near are played at once
const NEAR = 2; // spaces of the staff: from a note to its number
const SAME_MUSIC = 0.6; // of the numbers: then the tablature repeats the staff over it

const semitonesOf = 'C D EF G A B';
const midiOf = ({ diatonic, alter, octave }) => 12 * (Math.floor(diatonic / 7) + 1 + octave) + semitonesOf.indexOf(LETTERS[((diatonic % 7) + 7) % 7]) + alter;

function written(midi) {
  const [, letter, sign, octave] = /^([A-G])([♯♭]*)(-?\d+)$/.exec(spellNote(midi).letter);
  return { diatonic: Number(octave) * 7 + LETTERS.indexOf(letter), alter: sign.startsWith('♭') ? -sign.length : sign.length };
}

/** The numbers on a tablature: [{ x, midi, place: { string (0 is the lowest), fret } }]. Some apps draw a number of two digits in two pieces. */
export function fretsOf(texts, tab) {
  const digits = texts.filter(({ text, x, right, y, size }) => {
    const row = (y - BASELINE * size - tab.top) / tab.space;
    return /^\s*\d{1,2}\s*$/.test(text) && x > tab.left && right < tab.right + tab.space && row > -ON_LINE && row < 5 + ON_LINE && Math.abs(row - Math.round(row)) < ON_LINE;
  }).map(({ text, x, right, y, size }) => ({ text: text.trim(), x, right, size, row: Math.round((y - BASELINE * size - tab.top) / tab.space) }))
    .sort((a, b) => a.row - b.row || a.x - b.x);
  const numbers = [];
  for (const digit of digits) {
    const last = numbers.at(-1);
    if (last && last.row === digit.row && last.text.length === 1 && digit.text.length === 1 && digit.x - last.right < 0.08 * digit.size) numbers[numbers.length - 1] = { ...last, text: last.text + digit.text, right: digit.right };
    else numbers.push(digit);
  }
  return numbers.map(({ text, x, right, row }) => ({ x: (x + right) / 2, place: { string: 5 - row, fret: Number(text) } }))
    .filter(({ place }) => place.fret <= LAST_FRET)
    .map(({ x, place }) => ({ x, place, midi: GUITAR_TUNING[place.string] + place.fret }))
    .sort((a, b) => a.x - b.x);
}

const mod12 = (n) => ((n % 12) + 12) % 12;
const PITCHES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9 };

/** What a page says about the strings: { tuning: [MIDI note of each string, lowest first] or null, capo }, or null when it says nothing. */
export function readTuning(texts) {
  let [tuning, capo] = [null, 0];
  for (const { text } of texts) {
    const [, names] = /(?:tun(?:ing|ed)|チューニング|調弦)[^A-G]*((?:[A-G][#♯b♭]?[\s\-–,/]*){6})(?![A-Za-z])/i.exec(text) ?? [];
    if (names && !tuning) {
      const pitches = names.toUpperCase().match(/[A-G][#♯♭]?|(?<=[A-G])B(?=[\s\-–,/])/g).map((name) => mod12(PITCHES[name[0]] + (/[#♯]/.test(name) ? 1 : name.includes('♭') ? -1 : 0)));
      // Each string is tuned to the nearest such note, lower rather than higher.
      if (pitches.length === 6) tuning = pitches.map((pc, string) => { const up = mod12(pc - GUITAR_TUNING[string]); return GUITAR_TUNING[string] + (up < 6 ? up : up - 12); });
    }
    const [, fret] = /(?:capo|カポ)\D{0,12}?(\d{1,2}|\b[IVX]+\b)/i.exec(text) ?? [];
    if (fret && !capo) capo = Number(fret) || ROMAN[fret.toUpperCase()] || 0;
  }
  return tuning || (capo > 0 && capo < 12) ? { tuning, capo: capo < 12 ? capo : 0 } : null;
}

/** The note of a staff that a number stands under, or undefined. A staff may be written an octave higher than it sounds. */
function noteOver({ x, midi }, part, space) {
  return part.columns.flatMap(({ notes }) => notes).filter((note) => !note.isSmall && (midiOf(note) - midi) % 12 === 0 && Math.abs((note.left + note.right) / 2 - x) < NEAR * space)
    .toSorted((a, b) => Math.abs((a.left + a.right) / 2 - x) - Math.abs((b.left + b.right) / 2 - x))[0];
}

/** The tablature as a line of music of its own, in the shape readPage gives. */
function lineOf({ frets, bars, space, label, names = [] }) {
  const columns = [];
  for (const { x, midi, place } of frets) {
    const note = { ...written(midi), octave: 0, beats: 1, staffIndex: 0, place, isUnsure: true };
    const last = columns.at(-1);
    if (last && x - last.x < TOGETHER * space && !last.notes.some((other) => other.place.string === place.string)) last.notes.push(note);
    else columns.push({ x, left: x, notes: [note] });
  }
  columns.forEach(({ notes }) => notes.sort((a, b) => a.diatonic - b.diatonic));
  return { clefs: [GUITAR_CLEF], bars, columns, held: [], cut: { start: [], end: [] }, label, names };
}

/**
 * systems: of all pages, each with `tabs`: [{ over (the part it stands under, or -1), frets, bars, space, label, names }]. Gives each note its place,
 * or adds the tablature as a part where it holds other music than the staff over it. `tuning`: from readTuning, on the page that says it.
 */
export function settleTabs(systems) {
  const said = systems.find(({ tuning }) => tuning)?.tuning;
  if (said) {
    const strings = said.tuning ?? GUITAR_TUNING;
    for (const { tabs = [] } of systems) for (const { frets } of tabs) for (const fret of frets) fret.midi = strings[fret.place.string] + fret.place.fret + said.capo;
  }
  const isRepeat = new Map(); // by the part it stands under, for the whole piece
  const pairs = systems.flatMap(({ parts, tabs = [] }) => tabs.map((tab) => ({ tab, part: parts[tab.over] })));
  for (const over of new Set(pairs.map(({ tab }) => tab.over))) {
    const own = pairs.filter(({ tab, part }) => tab.over === over && part);
    const found = own.flatMap(({ tab, part }) => tab.frets.map((fret) => Boolean(noteOver(fret, part, tab.staffSpace))));
    isRepeat.set(over, found.length > 0 && found.filter(Boolean).length >= SAME_MUSIC * found.length);
  }
  return systems.map(({ parts, tabs = [], ...rest }) => {
    const added = [];
    for (const tab of tabs) {
      if (!isRepeat.get(tab.over)) { added.push({ after: tab.over, line: lineOf(tab) }); continue; }
      for (const fret of tab.frets) {
        const note = noteOver(fret, parts[tab.over], tab.staffSpace);
        if (note) note.place = fret.place;
      }
    }
    return { ...rest, parts: added.length ? [-1, ...parts.keys()].flatMap((index) => [...(index < 0 ? [] : [parts[index]]), ...added.filter(({ after }) => after === index).map(({ line }) => line)]) : parts };
  });
}
