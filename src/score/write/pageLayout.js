// A written sheet as lines of music that fit the screen, in the units of staffLayout.js: y = 0 is each line's bottom staff line.
import { clefBase } from '../musicxml.js';
import { heightOf, ledgers } from '../staffLayout.js';
import { midiOf, piecesOf } from './draft.js';

const CLEF_ROOM = 50;
const METRE_ROOM = 26;
const BAR_ROOM = 14; // from a bar line to its first note
const SIGN_ROOM = 9; // a sharp or a flat before a note
const PLACE_ROOM = 34; // where the next note goes
const MOST_STRETCH = 1.35; // of a line that is not full
const FULL = 0.72; // a line this full reaches to the edge
const ABOVE = 70; // the least a line needs over its bottom staff line, and below
const BELOW = 24;
const STEM = 34;
const NEAR_NOTE = 13;

const widthOf = ({ beats, notes }) => 20 + 14 * Math.sqrt(Math.min(4, beats)) + (notes.some(({ alter }) => alter) ? SIGN_ROOM : 0);

/** The notes of a piece with their heights, seconds side by side. */
function placed(piece, base) {
  return piece.notes.toSorted((a, b) => a.diatonic - b.diatonic).map((note, i, all) => {
    const y = heightOf(note, base);
    return { ...note, midi: midiOf(note), staff: 0, beats: piece.beats, y, ledgers: ledgers(y), dx: i > 0 && note.diatonic - all[i - 1].diatonic === 1 ? 12 : 0 };
  });
}

/** [{ bar (the first one's index), pieces: [{ ...piece, x, notes }], bars: [x of each bar line], place (x of the end), top, height }] */
export function layoutPage(draft, width) {
  const base = clefBase(draft.clef);
  const pieces = piecesOf(draft);
  const last = pieces.at(-1);
  const isFull = Boolean(last) && last.at + last.beats >= draft.beatsPerBar - 1e-6;
  const count = last ? last.bar + (isFull ? 2 : 1) : 1; // there is always a bar to go on in
  const bars = Array.from({ length: count }, (_, index) => {
    const own = pieces.filter(({ bar }) => bar === index);
    return { index, pieces: own, width: BAR_ROOM + own.reduce((sum, piece) => sum + widthOf(piece), 0) + (index === count - 1 ? PLACE_ROOM : 0) };
  });
  const lines = [];
  for (const bar of bars) {
    const line = lines.at(-1);
    if (line && line.used + bar.width <= line.room) { line.bars.push(bar); line.used += bar.width; }
    else lines.push({ bars: [bar], used: bar.width, room: width - CLEF_ROOM - (lines.length ? 0 : METRE_ROOM) });
  }
  return lines.map((line, i) => {
    const isLast = i === lines.length - 1;
    const share = line.used / line.room;
    const stretch = share > 1 || !isLast || share > FULL ? 1 / share : Math.min(MOST_STRETCH, 1 / share);
    let x = width - line.room;
    let place = null;
    const lineEnds = [];
    const own = line.bars.flatMap((bar) => {
      let at = x + BAR_ROOM * stretch;
      const all = bar.pieces.map((piece) => {
        const sign = piece.notes.some(({ alter }) => alter) ? SIGN_ROOM * stretch : 0;
        const here = { ...piece, x: at + sign, notes: placed(piece, base) };
        at += widthOf(piece) * stretch;
        return here;
      });
      if (isLast && bar === line.bars.at(-1)) place = at;
      x += bar.width * stretch;
      if (!(isLast && bar === line.bars.at(-1))) lineEnds.push(x);
      return all;
    });
    const ys = own.flatMap(({ notes }) => notes.map(({ y }) => y));
    const top = Math.min(-ABOVE, ...ys.map((y) => y - STEM));
    const bottom = Math.max(BELOW, ...ys.map((y) => y + (y < -20 ? STEM : 14)));
    return { bar: line.bars[0].index, pieces: own, bars: lineEnds, place, top, height: bottom - top };
  });
}

/** What a press at x on a line means: { type: 'choose' | 'place', at }. */
export function pressed(line, x, itemCount) {
  const near = line.pieces.reduce((best, piece) => (!best || Math.abs(piece.x - x) < Math.abs(best.x - x) ? piece : best), null);
  if (near && Math.abs(near.x - x) <= NEAR_NOTE) return { type: 'choose', at: near.item };
  const next = line.pieces.find((piece) => piece.x > x);
  if (next) return { type: 'place', at: next.isEnd ? next.item + 1 : next.item };
  return { type: 'place', at: line.pieces.length && line.place === null ? line.pieces.at(-1).item + 1 : itemCount };
}

/** Where the mark for the chosen note, or for the next one, stands: { line, x }. */
export function markOf(lines, { at, isOn }) {
  for (const [line, { pieces }] of lines.entries()) {
    const i = pieces.findIndex(({ item, isEnd }) => item === at && !isEnd);
    if (i >= 0) return { line, x: isOn ? pieces[i].x : i > 0 ? (pieces[i - 1].x + pieces[i].x) / 2 : pieces[i].x - 17 };
  }
  return { line: lines.length - 1, x: lines.at(-1).place };
}
