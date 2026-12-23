// Reads the notes of a page from where its symbols stand. Every pitch comes from the staff, the clef, the key and the
// accidentals before it in its bar; lengths come from lengths.js.
import { namesOver } from '../chordNames.js';
import { joinText } from './drawing.js';
import { readLengths, readMeters } from './lengths.js';
import { fretsOf, readTuning } from './readTab.js';
import { bitmapOf, matchShape } from './shapes.js';
import { findSystems } from './staves.js';

const SURE = Object.freeze({ head: 0.8, other: 0.66 });
const HEADS = Object.freeze({ whole: 4, half: 2, black: 1 });
const ALTERS = Object.freeze({ flat: -1, natural: 0, sharp: 1, doubleSharp: 2, doubleFlat: -2 });
const CLEF_NOTE = Object.freeze({ G: 32, F: 24, C: 28 }); // G4, F3, C4 as octave * 7 + letter
const SMALL = 0.8; // smaller heads are grace notes
const REACH = 7; // staff spaces from a staff to its furthest notes, when nothing else tells
// The codes of music symbols that say what they are (SMuFL).
const CODES = Object.freeze({ 0xe0a2: 'whole', 0xe0a3: 'half', 0xe0a4: 'black', 0xe0d8: 'whole', 0xe0d9: 'half', 0xe0db: 'black', 0xe0dd: 'half', 0xe260: 'flat', 0xe261: 'natural', 0xe262: 'sharp', 0xe263: 'doubleSharp', 0xe264: 'doubleFlat' });

const middle = ({ top, bottom }) => (top + bottom) / 2;
const TAB_REACH = 16; // spaces from a staff to the tablature under it

/** The staff a symbol belongs to: the one it stands on, or else the one its ledger lines lead to. */
function staffOf(staves, x, y, ledgers) {
  let best = null;
  for (const staff of staves) {
    if (x < staff.left - staff.space || x > staff.right + staff.space) continue;
    const away = Math.max(0, staff.top - y, y - staff.bottom) / staff.space;
    if (away > REACH + 4) continue;
    let missing = 0;
    const isAbove = y < staff.top;
    for (let k = 1; k <= Math.floor(away + 0.25); k += 1) {
      const at = isAbove ? staff.top - k * staff.space : staff.bottom + k * staff.space;
      if (!ledgers.some((line) => Math.abs(line.y1 - at) < 0.25 * staff.space && line.x1 < x && line.x2 > x)) missing += 1;
    }
    const cost = missing * 10 + away;
    if (!best || cost < best.cost) best = { staff, cost, missing };
  }
  return best;
}

function recognise(shape, space, references) {
  const { bounds, polygons, code } = shape;
  const [width, height] = [bounds.width / space, bounds.height / space];
  if (!(width > 0.4 && height > 0.4) || width > 4 || height > 10) return null;
  const match = matchShape(bitmapOf(polygons, bounds), width, height, references);
  if (code in CODES) return { name: CODES[code], scale: match?.scale ?? 1, anchor: match?.name === CODES[code] ? match.anchor : null };
  if (!match || match.name === 'other' || match.likeness < (match.name in HEADS ? SURE.head : SURE.other)) return null;
  return match;
}

/** The symbols on each staff, from left to right, with their height as a diatonic step above the bottom line. */
function placeSymbols(drawing, staves, references) {
  const ledgers = drawing.lines.filter(({ x1, x2, y1, y2 }) => y1 === y2 && x2 - x1 > 0);
  const placed = new Map(staves.map((staff) => [staff, []]));
  for (const shape of drawing.shapes) {
    const { bounds } = shape;
    const centre = (bounds.left + bounds.right) / 2;
    const near = staves.filter((staff) => bounds.bottom > staff.top - 12 * staff.space && bounds.top < staff.bottom + 12 * staff.space);
    if (!near.length) continue;
    const nearest = near.reduce((a, b) => (Math.abs(middle(a) - middle(bounds)) <= Math.abs(middle(b) - middle(bounds)) ? a : b));
    const match = recognise(shape, nearest.space, references);
    if (!match) continue;
    const y = match.name in HEADS || match.anchor === null ? middle(bounds) : bounds.top + match.anchor * bounds.height;
    const home = staffOf(near, centre, y, match.name in HEADS ? ledgers : []);
    if (!home || (match.name in HEADS && home.missing > 1)) continue;
    const step = Math.round((home.staff.bottom - y) / (home.staff.space / 2));
    placed.get(home.staff).push({ name: match.name, scale: match.scale, left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom, y, step, shape });
  }
  placed.forEach((symbols) => symbols.sort((a, b) => a.left - b.left));
  return placed;
}

/** Notes that sound together, from left to right: [{ x, left, notes }]. */
function columnsOf(heads, uprights) {
  const clusters = [];
  for (const head of heads) {
    const { space } = head.staff;
    const stems = uprights.filter(({ x1, y1, y2 }) => y2 - y1 > 1.5 * space && head.y > y1 - 0.6 * space && head.y < y2 + 0.6 * space
      && (Math.abs(x1 - head.left) < 0.25 * space || Math.abs(x1 - head.right) < 0.25 * space));
    [head.stem = null] = stems;
    head.stems = stems;
    head.isShared = stems.some(({ y1 }) => y1 < head.y - 1.2 * space) && stems.some(({ y2 }) => y2 > head.y + 1.2 * space); // one head for two voices
    const same = head.stem && clusters.find(({ stem }) => stem === head.stem);
    if (same) same.notes.push(head);
    else clusters.push({ stem: head.stem, notes: [head] });
  }
  for (const cluster of clusters) {
    const { stem, notes } = cluster;
    cluster.space = notes[0].staff.space;
    cluster.isUp = stem ? stem.y1 < Math.min(...notes.map(({ y }) => y)) - 1.2 * cluster.space : null;
    // With two heads side by side, the one on the stem's usual side stands on the beat.
    const usual = stem ? notes.filter((note) => (cluster.isUp ? Math.abs(note.right - stem.x1) : Math.abs(note.left - stem.x1)) < 0.25 * cluster.space) : notes;
    cluster.x = Math.min(...(usual.length ? usual : notes).map(({ left }) => left));
  }
  const columns = [];
  for (const cluster of clusters.toSorted((a, b) => a.x - b.x)) {
    const column = columns.at(-1);
    if (column && isTogether(column, cluster)) { column.notes.push(...cluster.notes); column.clusters.push(cluster); }
    else columns.push({ x: cluster.x, notes: [...cluster.notes], clusters: [cluster] });
  }
  return columns.map(({ x, notes }) => ({ x, left: Math.min(...notes.map((note) => note.left)), notes }));
}

function isTogether(column, cluster) {
  const away = (cluster.x - column.x) / cluster.space;
  if (away < 0.65) return true;
  if (away > 1.9) return false;
  // Two voices, or two whole notes, a step apart: set side by side because they would touch.
  return column.clusters.some((other) => other.notes.some((a) => cluster.notes.some((b) => a.staff === b.staff && Math.abs(a.step - b.step) <= 1
    && b.left - a.right < 0.3 * cluster.space && (other.isUp !== cluster.isUp || (other.isUp === null && a.step !== b.step)))));
}

/** Curves that hold a note on to the next one of the same height, rather than slurs. */
function findTies(shapes, columns, staff) {
  const { space } = staff;
  const own = columns.flatMap((column, index) => column.notes.filter((note) => note.staff === staff).map((note) => ({ note, index })));
  const held = [];
  const cut = { start: [], end: [] }; // ties that a line break cuts in two
  for (const { bounds, polygons, isCurved } of shapes) {
    if (!isCurved || bounds.width < 0.7 * space || bounds.height > 2.5 * space || bounds.width < 1.5 * bounds.height) continue;
    if (bounds.bottom < staff.top - REACH * space || bounds.top > staff.bottom + REACH * space) continue;
    const ends = [bounds.left, bounds.right].map((x) => {
      const ys = polygons.flatMap((polygon) => polygon.flatMap((value, i) => (i % 2 === 0 && Math.abs(value - x) < 0.12 * space ? [polygon[i + 1]] : [])));
      return ys.reduce((sum, y) => sum + y, 0) / ys.length;
    });
    if (Math.abs(ends[0] - ends[1]) > 0.5 * space) continue;
    const start = own.filter(({ note }) => bounds.left > note.left && bounds.left < note.right + 1.2 * space && Math.abs(note.y - ends[0]) < 1.5 * space);
    const end = own.filter(({ note }) => bounds.right < note.right && bounds.right > note.left - 1.2 * space && Math.abs(note.y - ends[1]) < 1.5 * space);
    const nearest = (list, y) => list.toSorted((a, b) => Math.abs(a.note.y - y) - Math.abs(b.note.y - y));
    const pairs = nearest(start, ends[0]).flatMap((a) => end.filter((b) => b.index > a.index && b.note.step === a.note.step).map((b) => [a, b]));
    if (pairs.length) {
      const isHeld = ([a, b]) => {
        const between = own.filter(({ index }) => index > a.index && index < b.index);
        return !between.length || !a.note.stem || a.note.isShared || between.some(({ note }) => isStemUp(note) !== isStemUp(a.note));
      };
      const pair = pairs.filter(([a]) => a.note.step === pairs[0][0].note.step).find(isHeld);
      if (pair) held.push([pair[0].note, pair[1].note]);
    } else if (start.length && !end.length && bounds.right > staff.right - 2.5 * space) cut.start.push(nearest(start, ends[0])[0].note);
    else if (end.length && !start.length && end.some(({ index }) => index === own[0].index)) cut.end.push(...end.map(({ note }) => note));
  }
  return { held, cut };
}

const isStemUp = ({ stem, y, staff }) => (stem ? stem.y1 < y - 1.2 * staff.space : null);

/** "8va" and the like (also a plain 8 with its line; at the start of a staff that is a bar number): where notes sound an octave away from where they stand. */
function findOctaves({ texts, lines }, staff, staves) {
  return texts.flatMap((item) => {
    const { text, x, y, right } = item;
    const match = /^\s*(?:(8|15)\s*(v[ab]|m[ab]|bassa|alta)?\s*$|[\ue511-\ue513\ue515-\ue517\ue51c]|[√Ã]\s*$)/i.exec(text);
    if (!match || (match[1] && !match[2] && (x < staff.left + 2 * staff.space || y > staff.top)) || y > staff.bottom + 7 * staff.space || y < staff.top - 7 * staff.space || (y > staff.top && y < staff.bottom)) return [];
    if (match[1] && isInNumber(item, texts)) return [];
    const away = (other) => Math.max(other.top - y, y - other.bottom);
    if (staves.some((other) => away(other) < away(staff) && other.left < x && other.right > x)) return []; // it stands nearer to another staff
    const dash = lines.filter((line) => line.y1 === line.y2 && line.x1 > staff.left + 2 * staff.space && line.x1 > right - staff.space && line.x1 < right + 4 * staff.space && Math.abs(line.y1 - y) < 2 * staff.space && line.x2 - line.x1 > staff.space);
    if (!dash.length) return [];
    const octaves = match[1] === '15' || /[\ue515-\ue517]/.test(text) ? 2 : 1; // SMuFL has whole signs of its own; Finale's Maestro has √ for 8va
    return [{ from: x - staff.space, to: Math.max(...dash.map(({ x2 }) => x2)) + 0.5 * staff.space, octaves: y < staff.top ? octaves : -octaves }];
  });
}

/** An 8 of a bar number or a tempo, where each digit is drawn on its own. */
const isInNumber = (eight, texts) => texts.some((other) => other !== eight && Math.abs(other.y - eight.y) < 0.2 * eight.size
  && ((/\d\s*$/.test(other.text) && Math.abs(other.right - eight.x) < 0.3 * eight.size) || (/^\s*\d/.test(other.text) && Math.abs(other.x - eight.right) < 0.3 * eight.size)));

/** Clefs with a small 8 above or below them. */
function clefOf(symbol, staff, { texts, shapes }) {
  const [, sign, part] = /^clef([GFC])(8down|8up)?$/.exec(symbol.name);
  const isEight = (item) => item.text.trim() === '8' && isBeside(item) && !isInNumber(item, texts);
  const isBeside = ({ x, y, right }) => (x + right) / 2 > symbol.left && (x + right) / 2 < symbol.right && shapes.length > 0
    && (Math.abs(y - symbol.bottom) < 2.5 * staff.space || Math.abs(y - symbol.top) < 1.5 * staff.space);
  const eight = part ? null : texts.find(isEight);
  const octave = part === '8down' ? -1 : part === '8up' ? 1 : !eight ? 0 : eight.y > middle(symbol) ? -1 : 1;
  return { sign, base: CLEF_NOTE[sign] - symbol.step + octave * 7 };
}

/** What a staff says besides its notes, in order: clefs, bar lines and keys; and which note each accidental belongs to. */
function readSigns(symbols, columns, bars, staff, drawing) {
  const heads = columns.map((column) => ({ column, notes: column.notes.filter((note) => note.staff === staff) })).filter(({ notes }) => notes.length)
    .map((item) => ({ ...item, edge: Math.min(...item.notes.map(({ left }) => left)) }));
  const own = new Map();
  const loose = [];
  for (const symbol of symbols.filter(({ name }) => name in ALTERS).toReversed()) {
    const next = heads.find(({ edge, notes }) => edge > symbol.left - 0.1 * staff.space || notes.some(({ left }) => left > symbol.left));
    const note = next?.notes.find(({ step, left }) => step === symbol.step && left > symbol.left);
    if (note && Math.min(next.edge, note.left) - symbol.right < 1.1 * staff.space) { own.set(note, ALTERS[symbol.name]); next.edge = Math.min(next.edge, symbol.left); }
    else loose.push(symbol);
  }
  // A key stands on the staff beside a bar line, with no note between them. Small signs over a trill or a turn are no key.
  const isInKey = ({ step, left, right }) => {
    const [from, to] = [Math.max(-Infinity, ...bars.filter((x) => x < left)), Math.min(Infinity, ...bars.filter((x) => x > left))];
    const notes = columns.flatMap((column) => column.notes);
    return step >= -1 && step <= 9 && !notes.some((note) => note.staff === staff && note.left < right && note.right > left)
      && (!notes.some((note) => note.left > from && note.left < left) || !notes.some((note) => note.left > left && note.left < to));
  };
  const signs = [
    ...symbols.filter(({ name }) => name.startsWith('clef')).map((symbol) => ({ x: symbol.left, clef: clefOf(symbol, staff, drawing) })),
    ...bars.map((x) => ({ x, isBar: true })),
    ...loose.toReversed().filter((symbol) => isInKey(symbol)).map((symbol) => ({ x: symbol.left, key: ALTERS[symbol.name], step: symbol.step })),
  ];
  return { signs: signs.sort((a, b) => a.x - b.x), own };
}

function barsOf(staff, uprights, heads) {
  const { space } = staff;
  const xs = uprights.filter(({ x1, y1, y2 }) => x1 > staff.left + space && x1 < staff.right + space && y1 < staff.top + 0.35 * space && y2 > staff.bottom - 0.35 * space
    && !heads.some((head) => head.stems.some((stem) => Math.abs(stem.x1 - x1) < 0.05 * space))).map(({ x1 }) => x1);
  return xs.filter((x, i) => i === 0 || x - xs[i - 1] > 1.2 * space);
}

/** Reads one staff's pitches in place. memory: { clef, key }, which carries on to the next line of music. */
function readPitches(columns, staff, { signs, own }, memory, octaves) {
  let { clef, key } = memory;
  let inBar = new Map();
  let run = null; // the key signature being read
  let at = 0;
  const firstHead = columns.find(({ notes }) => notes.some((note) => note.staff === staff))?.left ?? Infinity;
  if (signs.some(({ clef: any, x }) => any && x < Math.min(firstHead, staff.left + 6 * staff.space))) key = new Map(); // every line starts with its key
  const take = (sign) => {
    if (sign.isBar) { inBar = new Map(); run = null; } else if (sign.clef) { clef = sign.clef; run = null; } else {
      const letter = (((clef.base + sign.step) % 7) + 7) % 7;
      if (!run) run = { hasAlter: false };
      if (sign.key === 0) { key = new Map(key); key.delete(letter); } else {
        key = run.hasAlter ? new Map(key) : new Map();
        run.hasAlter = true;
        key.set(letter, sign.key);
      }
    }
  };
  for (const { notes } of columns) {
    for (const note of notes.filter((item) => item.staff === staff)) {
      while (at < signs.length && signs[at].x < note.left) { take(signs[at]); at += 1; }
      run = null;
      const diatonic = clef.base + note.step;
      if (own.has(note)) inBar.set(diatonic, own.get(note));
      const letter = ((diatonic % 7) + 7) % 7;
      note.alter = own.get(note) ?? inBar.get(diatonic) ?? key.get(letter) ?? 0;
      note.isMarked = own.has(note);
      note.diatonic = diatonic;
      note.octave = octaves.find(({ from, to }) => note.left >= from && note.left <= to)?.octaves ?? 0;
    }
  }
  while (at < signs.length) { take(signs[at]); at += 1; }
  return { clef, key };
}

const START = Object.freeze({ clef: { sign: 'G', base: 30 }, key: new Map() });

/**
 * drawing: from readDrawing. references: the reference shapes. memories: what each staff ended the last page with (changed in place).
 * Returns the systems: [{ parts: [{ clefs, bars, columns, rests, meters, cut, label, names }], tabs (as settleTabs takes them) }].
 */
export function readPage(drawing, references, memories) {
  const found = findSystems(drawing);
  const { staves, uprights, systems } = found;
  // Fret numbers are no 8va signs.
  const onTab = ({ x, y }) => found.tabs.some((tab) => x > tab.left && x < tab.right && y > tab.top - tab.space && y < tab.bottom + tab.space);
  const words = found.tabs.length ? { ...drawing, texts: drawing.texts.filter((text) => !onTab(text)) } : drawing;
  const placed = placeSymbols(drawing, staves, references);
  const known = new Set([...placed.values()].flat().map(({ shape }) => shape));
  const read = systems.map((parts) => ({
    top: parts[0][0].top,
    tabs: [],
    parts: parts.map((together, partIndex) => {
      const heads = together.flatMap((staff, index) => placed.get(staff).filter(({ name }) => name in HEADS).map((symbol) => ({ ...symbol, staff, staffIndex: index, beats: HEADS[symbol.name], isSmall: symbol.scale < SMALL })));
      const columns = columnsOf(heads.sort((a, b) => a.left - b.left), uprights);
      const bars = barsOf(together[0], uprights, heads);
      const meters = readMeters(drawing.shapes, together[0]);
      const rests = readLengths(words, together, columns, (shape) => known.has(shape), meters);
      const held = [];
      const cut = { start: [], end: [] };
      const clefs = together.map((staff, index) => {
        const id = `${partIndex}:${index}`;
        const signs = readSigns(placed.get(staff), columns, bars, staff, drawing);
        const memory = readPitches(columns, staff, signs, memories.get(id) ?? START, findOctaves(words, staff, staves));
        const first = signs.signs.find(({ clef }) => clef)?.clef ?? memories.get(id)?.clef ?? START.clef;
        memories.set(id, memory);
        const ties = findTies(drawing.shapes, columns, staff);
        held.push(...ties.held);
        cut.start.push(...ties.cut.start);
        cut.end.push(...ties.cut.end);
        return first;
      });
      const [staff] = together;
      const label = joinText(drawing.texts.filter(({ x, right, y }) => right < staff.left + staff.space && x >= 0 && y > staff.top - staff.space && y < together.at(-1).bottom + staff.space));
      return { clefs, bars, columns, rests, meters, held, cut, label, names: namesOver(drawing, staff) };
    }),
  }));
  for (const tab of found.tabs) {
    const staff = staves.filter(({ bottom, left }) => bottom < tab.top && Math.abs(left - tab.left) < 3 * tab.space).at(-1);
    const isUnder = staff && tab.top - staff.bottom < TAB_REACH * staff.space;
    const system = isUnder ? systems.findIndex((parts) => parts.some((together) => together.includes(staff))) : -1;
    const item = { over: isUnder ? systems[system].findIndex((together) => together.includes(staff)) : -1, frets: fretsOf(drawing.texts, tab), bars: barsOf(tab, uprights, []), space: tab.space, staffSpace: staff?.space ?? tab.space, label: '', names: namesOver(words, tab) };
    if (isUnder) read[system].tabs.push(item);
    else read.push({ top: tab.top, parts: [], tabs: [item] });
  }
  return read.sort((a, b) => a.top - b.top).map(({ parts, tabs }) => (tabs.length ? { parts, tabs, tuning: readTuning(drawing.texts) } : { parts }));
}
