// Reads a MusicXML score into parts and steps (see readScore.js for the shape). Rests, grace notes, cue notes and drums are
// left out; repeats are read once, as they are written.
import { qualityOf } from './chordNames.js';
import { gatherSteps } from './steps.js';
import { GUITAR_CLEF, joinTab } from './tab.js';

const SEMITONES = Object.freeze({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 });
const LETTERS = 'CDEFGAB';
const CLEF_NOTE = Object.freeze({ G: 32, F: 24, C: 28 }); // G4, F3, C4 as octave * 7 + letter
const CLEF_LINE = Object.freeze({ G: 2, F: 4, C: 3 });

const child = (node, name) => [...node.children].find(({ localName }) => localName === name) ?? null;
const children = (node, name) => [...node.children].filter(({ localName }) => localName === name);
const text = (node, name) => child(node, name)?.textContent.trim() ?? null;
const number = (node, name, fallback = 0) => {
  const value = Number.parseFloat(node && text(node, name));
  return Number.isFinite(value) ? value : fallback;
};

/** Where a clef puts notes: the diatonic number (octave * 7 + letter) of the staff's bottom line. */
export function clefBase(sign, line = CLEF_LINE[sign], octaveChange = 0) {
  return CLEF_NOTE[sign] - (line - 1) * 2 + octaveChange * 7;
}

function readClef(node) {
  const sign = text(node, 'sign');
  if (!(sign in CLEF_NOTE)) return null;
  return { sign, base: clefBase(sign, number(node, 'line', CLEF_LINE[sign]), number(node, 'clef-octave-change')) };
}

function readPitch(note, shift) {
  const pitch = child(note, 'pitch');
  const letter = pitch && text(pitch, 'step');
  if (!(letter in SEMITONES)) return null;
  const alter = Math.round(number(pitch, 'alter'));
  const octave = number(pitch, 'octave', 4);
  return { midi: 12 * (octave + 1) + SEMITONES[letter] + alter + shift, diatonic: octave * 7 + LETTERS.indexOf(letter), letter, alter };
}

/** The string (0 = the lowest of six) and fret a file gives, or null. */
function readPlace(note) {
  const technical = children(note, 'notations').map((item) => child(item, 'technical')).find(Boolean);
  const [string, fret] = ['string', 'fret'].map((name) => Number.parseInt((technical && text(technical, name)) ?? '', 10));
  return string >= 1 && string <= 6 && fret >= 0 ? { string: 6 - string, fret } : null;
}

/** A chord name over the staff, or null for "no chord". */
function readHarmony(node) {
  const root = child(node, 'root');
  const letter = root && text(root, 'root-step');
  if (!(letter in SEMITONES)) return null;
  const kind = text(node, 'kind') ?? 'major';
  return { root: (SEMITONES[letter] + Math.round(number(root, 'root-alter')) + 12) % 12, ...qualityOf(/^(dim|half-dim)/.test(kind) ? 'dim' : /^minor/.test(kind) ? 'm' : '') };
}

function readPart(node, name) {
  const found = [];
  const tabs = new Set();
  const measures = [];
  const clefs = [];
  let isExact = false; // whether the file says how the part sounds
  const chords = [];
  let divisions = 1;
  let shift = 0;
  let start = 0;
  for (const measure of children(node, 'measure')) {
    let at = start;
    let end = start;
    let onset = start;
    measures.push({ beat: start, label: measure.getAttribute('number') ?? String(measures.length + 1) });
    for (const item of measure.children) {
      const length = number(item, 'duration') / divisions;
      if (item.localName === 'attributes') {
        divisions = number(item, 'divisions', divisions) || divisions;
        const transpose = child(item, 'transpose');
        if (transpose) isExact = true;
        if (transpose) shift = number(transpose, 'chromatic') + 12 * number(transpose, 'octave-change');
        for (const clef of children(item, 'clef')) {
          const staff = (Number(clef.getAttribute('number')) || 1) - 1;
          if (text(clef, 'sign') === 'TAB') { tabs.add(staff); isExact = true; }
          if (number(clef, 'clef-octave-change')) isExact = true;
          clefs[staff] ??= readClef(clef);
        }
      } else if (item.localName === 'backup') at -= length;
      else if (item.localName === 'forward') at += length;
      else if (item.localName === 'harmony') { const chord = readHarmony(item); if (chord) chords.push({ beat: at + number(item, 'offset') / divisions, chord }); }
      else if (item.localName === 'note' && !child(item, 'grace')) {
        if (!child(item, 'chord')) { onset = at; at += length; }
        const pitch = child(item, 'cue') ? null : readPitch(item, shift);
        const ties = children(item, 'tie').map((tie) => tie.getAttribute('type'));
        const place = pitch && readPlace(item);
        if (pitch) found.push([{ ...pitch, staff: number(item, 'staff', 1) - 1, beats: length, ...(place ? { place } : {}) }, onset, { isEnd: ties.includes('stop'), isStart: ties.includes('start') }, measures.length - 1]);
      }
      end = Math.max(end, at);
    }
    start = end;
  }

  const steps = gatherSteps();
  const { notes, staves } = joinTab(found, tabs, Math.max(1, clefs.length));
  notes.forEach((item) => steps.add(...item));
  // Tablature has no clef for its notes. Those of a part that is transposed are written an octave up, as on a guitar's page.
  return { name, clefs: staves.map((staff) => (tabs.has(staff) ? (shift ? { sign: 'G', base: clefBase('G') } : GUITAR_CLEF) : clefs[staff] ?? { sign: 'G', base: clefBase('G') })), measures, steps: steps.all(), chords, isExact };
}

/** xml: the document's text. Throws when it is not a part-wise MusicXML score. */
export function readMusicXml(xml) {
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
  if (root.localName !== 'score-partwise') throw new Error('Not a part-wise MusicXML score');
  const work = child(root, 'work');
  const names = new Map(children(child(root, 'part-list') ?? root, 'score-part').map((part) => [part.getAttribute('id'), text(part, 'part-name')]));
  return {
    title: (work && text(work, 'work-title')) || text(root, 'movement-title') || null,
    parts: children(root, 'part').map((part) => readPart(part, names.get(part.getAttribute('id')) || null)),
  };
}
