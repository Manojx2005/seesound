// Turns the reading model's symbols into the lines of music that joinSystems puts together.
import { clefBase } from '../musicxml.js';
import { timeSystem } from '../pdf/timing.js';

const LETTERS = 'CDEFGAB';
const SHARPS = [3, 0, 4, 1, 5, 2, 6]; // the order sharps are added to a key: F C G D A E B; flats go the other way
const ALTERS = Object.freeze({ '#': 1, '##': 2, N: 0, b: -1, bb: -2 });
const DOTS = [1, 1.5, 1.75];
const BAR_WIDTH = 1e5;
const BEAT_WIDTH = 100;
const TURN = 10; // between symbols that follow each other: nearer ones would count as one moment

/** "note_8." → 0.75 beats. The model names every length itself, those of tuplets too: 12 is an eighth in threes. */
function lengthOf(rhythm) {
  const [, length, dots] = /^(?:note|rest)_(\d+)G?(\.*)$/.exec(rhythm) ?? [];
  return length === undefined ? 1 : (Number(length) ? 4 / Number(length) : 8) * DOTS[dots.length];
}

const wayOf = ({ position }) => (position.endsWith('2') ? 'down' : 'up'); // the second voice of a staff

/** Puts everything where its time is, not its turn: the lines of a system are read one by one, but sound together. */
function placeByTime(line) {
  const bars = timeSystem([line]);
  const at = (bar, beat) => bar * BAR_WIDTH + beat * BEAT_WIDTH;
  const rests = line.rests.map((rest) => {
    const bar = bars.findIndex(({ x }) => rest.x <= x);
    return { ...rest, x: at(bar, bars[bar].moments.find(({ x }) => x === rest.x)?.beat ?? 0) };
  });
  const columns = line.columns.filter(({ beat }) => beat !== undefined).map(({ notes, bar, beat }) => ({ x: at(bar, beat), notes }));
  return { ...line, rests, columns, bars: line.bars.map((_, bar) => at(bar + 1, 0) - BEAT_WIDTH / 2) };
}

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

/** symbols: from read(). staves: 1 or 2. Returns a line as readPage gives it: { clefs, bars, columns, rests, held, cut, label }. */
export function readSymbols(symbols, staves) {
  const clefs = [];
  const bars = [];
  const columns = [];
  const rests = [];
  const held = [];
  const open = new Map();
  let key = new Map();
  let inBar = new Map();
  let shift = [0, 0];
  let octave = [0, 0];
  let x = 0;
  const staffOf = ({ position }) => (staves > 1 && position.startsWith('lower') ? 1 : 0);
  for (const group of together(symbols)) {
    x += TURN;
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
      else if (rhythm.startsWith('rest')) rests.push({ x, y: 0, staffIndex: staff, way: null, beats: /^rest_(1|\d+m)$/.test(rhythm) ? 'bar' : lengthOf(rhythm) });
    }
    if (!notes.length) continue;
    const heads = notes.map(({ symbol, staff }) => {
      const letter = LETTERS.indexOf(symbol.pitch[0]);
      const diatonic = (Number(symbol.pitch[1]) + octave[staff]) * 7 + letter;
      const place = staff + ':' + diatonic;
      const isMarked = symbol.lift in ALTERS;
      if (isMarked) inBar.set(place, ALTERS[symbol.lift]);
      const beats = lengthOf(symbol.rhythm);
      return { staffIndex: staff, diatonic, octave: shift[staff], alter: inBar.get(place) ?? key.get(letter) ?? 0, isMarked, isSmall: /G/.test(symbol.rhythm), beats, lengths: [{ way: wayOf(symbol), beats }], slur: symbol.slur, place };
    });
    for (const head of heads) { // a curve to the same note right after it is a tie
      const from = open.get(head.place);
      if (from && from.column === columns.length - 1 && head.slur.includes('slurStop')) held.push([from.head, head]);
    }
    for (const head of heads) if (/slurStart/.test(head.slur)) open.set(head.place, { head, column: columns.length }); else open.delete(head.place);
    columns.push({ x, notes: heads });
  }
  return placeByTime({ clefs: Array.from({ length: staves }, (_, i) => clefs[i] ?? { sign: i ? 'F' : 'G', base: clefBase(i ? 'F' : 'G') }), bars, columns, rests, held, cut: { start: [], end: [] }, label: '' });
}
