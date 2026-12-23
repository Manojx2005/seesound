// Turns the reading model's symbols into the lines of music that joinSystems puts together.
import { clefBase } from '../musicxml.js';

const LETTERS = 'CDEFGAB';
const SHARPS = [3, 0, 4, 1, 5, 2, 6]; // the order sharps are added to a key: F C G D A E B; flats go the other way
const ALTERS = Object.freeze({ '#': 1, '##': 2, N: 0, b: -1, bb: -2 });
const HOLLOW = Object.freeze({ 0: 4, 1: 4, 2: 2, 3: 2 });

function keyOf(count) {
  const letters = count > 0 ? SHARPS.slice(0, count) : SHARPS.toReversed().slice(0, -count);
  return new Map(letters.map((letter) => [letter, Math.sign(count)]));
}

/** Symbols that sound or stand together: the model writes "chord" between them. */
function together(symbols) {
  const groups = [];
  let isJoined = false;
  for (const symbol of symbols) {
    if (symbol.rhythm === 'chord') { isJoined = true; continue; }
    if (isJoined && groups.length) groups.at(-1).push(symbol);
    else groups.push([symbol]);
    isJoined = false;
  }
  return groups;
}

/** symbols: from read(). staves: 1 or 2. Returns a line as readPage gives it: { clefs, bars, columns, held, cut, label }. */
export function readSymbols(symbols, staves) {
  const clefs = [];
  const bars = [];
  const columns = [];
  const held = [];
  const open = new Map();
  let key = new Map();
  let inBar = new Map();
  let shift = [0, 0];
  let octave = [0, 0];
  let x = 0;
  const staffOf = ({ position }) => (staves > 1 && position.startsWith('lower') ? 1 : 0);
  for (const group of together(symbols)) {
    x += 1;
    const notes = [];
    for (const symbol of group) {
      const { rhythm } = symbol;
      const staff = staffOf(symbol);
      if (/barline|repeat/.test(rhythm)) { if (bars.at(-1) !== x) bars.push(x); inBar = new Map(); } else if (rhythm.startsWith('keySignature')) key = keyOf(Number(rhythm.split('_')[1]));
      else if (rhythm.startsWith('octaveShift')) shift = shift.with(staff, rhythm.endsWith('8va') ? 1 : rhythm.endsWith('8vb') ? -1 : 0);
      else if (rhythm.startsWith('clef')) {
        const [, sign, line, eight] = /^clef_([GFC])(\d)_?(8v[ab])?/.exec(rhythm) ?? [];
        if (!sign) continue;
        octave = octave.with(staff, eight === '8vb' ? -1 : eight === '8va' ? 1 : 0);
        clefs[staff] ??= { sign, base: clefBase(sign, Number(line), octave[staff]) };
      } else if (rhythm.startsWith('note') && /^[A-G]\d$/.test(symbol.pitch)) notes.push({ symbol, staff });
    }
    if (!notes.length) continue;
    const heads = notes.map(({ symbol, staff }) => {
      const letter = LETTERS.indexOf(symbol.pitch[0]);
      const diatonic = (Number(symbol.pitch[1]) + octave[staff]) * 7 + letter;
      const place = staff + ':' + diatonic;
      const isMarked = symbol.lift in ALTERS;
      if (isMarked) inBar.set(place, ALTERS[symbol.lift]);
      const [, length, small] = /^note_(\d+)(G)?/.exec(symbol.rhythm);
      return { staffIndex: staff, diatonic, octave: shift[staff], alter: inBar.get(place) ?? key.get(letter) ?? 0, isMarked, isSmall: Boolean(small), beats: HOLLOW[length] ?? 1, slur: symbol.slur, place };
    });
    for (const head of heads) { // a curve to the same note right after it is a tie
      const from = open.get(head.place);
      if (from && from.column === columns.length - 1 && head.slur.includes('slurStop')) held.push([from.head, head]);
    }
    for (const head of heads) if (/slurStart/.test(head.slur)) open.set(head.place, { head, column: columns.length }); else open.delete(head.place);
    columns.push({ x, notes: heads });
  }
  return { clefs: Array.from({ length: staves }, (_, i) => clefs[i] ?? { sign: i ? 'F' : 'G', base: clefBase(i ? 'F' : 'G') }), bars, columns, held, cut: { start: [], end: [] }, label: '' };
}
