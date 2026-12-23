// Reads MuseScore's own files (.mscx, and .mscz, which is the same in a ZIP) into parts and steps (see readScore.js for the shape).
import { clefBase } from './musicxml.js';
import { qualityOf } from './chordNames.js';
import { gatherSteps } from './steps.js';
import { GUITAR_CLEF, joinTab } from './tab.js';

const LENGTHS = Object.freeze({ long: 16, breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125, '64th': 0.0625, '128th': 0.03125, '256th': 0.015625 });
const SEMITONES = Object.freeze({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 });
const LETTERS = 'CDEFGAB';
const FIFTHS = 'FCGDAEB'; // MuseScore spells a note by its place on the line of fifths; 13 is F, 14 is C

const child = (node, name) => [...node.children].find(({ localName }) => localName === name) ?? null;
const children = (node, name) => [...node.children].filter(({ localName }) => localName === name);
const text = (node, name) => (node && child(node, name)?.textContent.trim()) || null;
const isGrace = (chord) => [...chord.children].some(({ localName }) => /^(acciaccatura|appoggiatura|grace\d+(after)?)$/.test(localName));

function fraction(value) {
  const [above, below] = (value ?? '').split('/').map(Number);
  return below ? 4 * above / below : 0;
}

function readClef(name) {
  const [, sign, line, eight] = /^([GFC])(\d)?(8v[ab])?/.exec(name ?? '') ?? [];
  if (!sign) return null;
  return { sign, base: clefBase(sign, line ? Number(line) : undefined, eight === '8vb' ? -1 : eight === '8va' ? 1 : 0) };
}

/** pitch: as it sounds. shift: from the written pitch to the sounding one. */
function readNote(note, shift, staff, beats) {
  const sounding = Number(text(note, 'pitch'));
  const fifth = Number((shift && text(note, 'tpc2')) || text(note, 'tpc') || 14) - 13;
  const letter = FIFTHS[((fifth % 7) + 7) % 7];
  const alter = Math.floor(fifth / 7);
  const octave = Math.round((sounding - shift - alter - SEMITONES[letter]) / 12) - 1;
  const [string, fret] = ['string', 'fret'].map((name) => Number.parseInt(text(note, name) ?? '', 10)); // the highest string is 0
  const place = string >= 0 && string < 6 && fret >= 0 ? { place: { string: 5 - string, fret } } : {};
  return { midi: sounding, diatonic: octave * 7 + LETTERS.indexOf(letter), letter, alter, staff, beats, ...place };
}

function readParts(score) {
  return children(score, 'Part').map((part) => {
    const instrument = child(part, 'Instrument');
    const staves = children(part, 'Staff');
    return {
      name: text(instrument, 'longName') ?? text(part, 'trackName') ?? text(instrument, 'trackName'),
      shift: Number(text(instrument, 'transposeChromatic') ?? 0),
      isDrums: text(instrument, 'useDrumset') === '1',
      ids: staves.map((staff) => staff.getAttribute('id')),
      clefs: staves.map((staff) => readClef(text(staff, 'defaultClef'))),
      tabs: new Set(staves.flatMap((staff, i) => (/^TAB/.test(text(staff, 'defaultClef') ?? '') || child(staff, 'StaffType')?.getAttribute('group') === 'tablature' ? [i] : []))),
    };
  });
}

/** A chord name: its root is counted in fifths, with C at 14. */
function readHarmony(node) {
  const info = child(node, 'harmonyInfo') ?? node;
  const fifths = Number.parseInt(text(info, 'root'), 10);
  return Number.isFinite(fifths) ? { root: ((((fifths - 14) * 7) % 12) + 12) % 12, ...qualityOf(text(info, 'name') ?? '') } : null;
}

/** Reads one staff's measures. onNote(note, beat, tie, measure). Returns the measures and the first clef. */
function readStaff(node, staff, shift, onNote) {
  const measures = [];
  const chords = [];
  let clef = null;
  let start = 0;
  let bar = 4;
  let number = 0;
  for (const measure of children(node, 'Measure')) {
    const voices = children(measure, 'voice');
    let end = start;
    number += text(measure, 'irregular') ? 0 : 1;
    measures.push({ beat: start, label: String(number) });
    for (const voice of voices.length ? voices : [measure]) {
      let at = start;
      const tuplets = [];
      for (const item of voice.children) {
        const name = item.localName;
        if (name === 'Clef') clef ??= readClef(text(item, 'transposingClefType') ?? text(item, 'concertClefType'));
        else if (name === 'TimeSig') bar = 4 * Number(text(item, 'sigN') ?? 4) / Number(text(item, 'sigD') ?? 4);
        else if (name === 'Tuplet') tuplets.push(Number(text(item, 'normalNotes')) / Number(text(item, 'actualNotes')));
        else if (name === 'endTuplet') tuplets.pop();
        else if (name === 'Harmony') { const chord = readHarmony(item); if (chord) chords.push({ beat: at, chord }); }
        else if (name === 'location') at += fraction(text(item, 'fractions'));
        else if (name === 'Chord' || name === 'Rest') {
          if (isGrace(item)) continue;
          const type = text(item, 'durationType');
          const dots = Number(text(item, 'dots') ?? 0);
          const length = type === 'measure' ? fraction(text(item, 'duration')) || bar : (LENGTHS[type] ?? 1) * (2 - 0.5 ** dots) * tuplets.reduce((a, b) => a * b, 1);
          for (const note of children(item, 'Note')) {
            const ties = children(note, 'Spanner').filter((spanner) => spanner.getAttribute('type') === 'Tie');
            onNote(readNote(note, shift, staff, length), at, { isEnd: ties.some((tie) => child(tie, 'prev')), isStart: ties.some((tie) => child(tie, 'next')) }, measures.length - 1);
          }
          at += length;
        }
      }
      end = Math.max(end, at);
    }
    start += measure.getAttribute('len') ? fraction(measure.getAttribute('len')) : Math.max(bar, end - start);
  }
  return { measures, clef, chords };
}

/** xml: the text of a .mscx document (MuseScore 3 or later). */
export function readMscx(xml) {
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
  const score = root.localName === 'museScore' && child(root, 'Score');
  if (!score) throw new Error('Not a MuseScore file');
  const staves = new Map(children(score, 'Staff').map((staff) => [staff.getAttribute('id'), staff]));
  const title = children(score, 'metaTag').find((tag) => tag.getAttribute('name') === 'workTitle')?.textContent.trim();
  let next = 0;
  const parts = readParts(score).map(({ name, shift, isDrums, ids, clefs, tabs }) => {
    const steps = gatherSteps();
    const found = [];
    const read = ids.map((id, index) => { // some versions number the staves only where the music is
      next += 1;
      const node = staves.get(id ?? String(next)) ?? staves.get(String(next));
      return node ? readStaff(node, index, shift, isDrums ? () => {} : (...item) => found.push(item)) : { measures: [], clef: null, chords: [] };
    });
    const { notes, staves: kept } = joinTab(found, tabs, ids.length);
    notes.forEach((item) => steps.add(...item));
    return {
      name,
      isExact: true,
      clefs: kept.map((i) => (tabs.has(i) ? GUITAR_CLEF : clefs[i] ?? read[i].clef ?? { sign: 'G', base: clefBase('G') })),
      measures: read[0]?.measures ?? [],
      steps: steps.all(),
      chords: read.find(({ chords }) => chords.length)?.chords ?? [],
    };
  });
  return { title: title || null, parts };
}
