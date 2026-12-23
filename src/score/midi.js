// Reads a standard MIDI file into the same parts and steps as a MusicXML score.
import { spellNote } from '../sound/notes/spelling.js';
import { clefBase } from './musicxml.js';
import { GUITAR_CLEF } from './tab.js';

const DRUM_CHANNEL = 9;
const GUITARS = Object.freeze([24, 31]); // the sounds of a standard MIDI set that are guitars
const TOGETHER_BEATS = 0.07; // a chord played by hand is never perfectly together
const MIDDLE_C = 60;
const LETTERS = 'CDEFGAB';
const DATA_BYTES = Object.freeze({ 8: 2, 9: 2, 10: 2, 11: 2, 12: 1, 13: 1, 14: 2 });

function readTrack(bytes, view, from, to, found) {
  let at = from;
  let tick = 0;
  let status = 0;
  const varint = () => {
    let value = 0;
    for (let i = 0; i < 4 && at < to; i += 1) {
      const byte = bytes[at++];
      value = value * 128 + (byte & 127);
      if (byte < 128) break;
    }
    return value;
  };
  const track = { name: null, notes: [], sounds: new Map() };
  const open = new Map();
  while (at < to) {
    tick += varint();
    if (bytes[at] >= 128) status = bytes[at++];
    if (status < 128) throw new Error('Damaged MIDI track');
    if (status >= 0xf0) {
      const type = status === 0xff ? bytes[at++] : null;
      const length = varint();
      const data = bytes.subarray(at, at + length);
      if (type === 3) track.name = new TextDecoder().decode(data).trim() || null;
      if (type === 0x58 && length >= 2) found.meters.push({ tick, beats: data[0] * 4 / 2 ** data[1] });
      if (type === 0x59 && length >= 2) found.key ??= { fifths: view.getInt8(at), isMinor: data[1] === 1 };
      if (type === 0x2f) break;
      at += length;
      continue;
    }
    const kind = status >> 4;
    const channel = status & 15;
    const pitch = bytes[at];
    const velocity = bytes[at + 1];
    at += DATA_BYTES[kind];
    if (kind === 12 && !track.sounds.has(channel)) track.sounds.set(channel, pitch);
    if ((kind !== 8 && kind !== 9) || channel === DRUM_CHANNEL) continue;
    const id = channel * 128 + pitch;
    const sounding = open.get(id);
    if (sounding) { sounding.end = tick; open.delete(id); }
    if (kind === 9 && velocity > 0) {
      const note = { midi: pitch, channel, start: tick, end: tick };
      track.notes.push(note);
      open.set(id, note);
    }
  }
  return track;
}

function measuresUntil(lastBeat, meters, division) {
  const changes = meters.map(({ tick, beats }) => ({ beat: tick / division, beats })).filter(({ beats }) => beats > 0).sort((a, b) => a.beat - b.beat);
  const measures = [];
  let length = 4;
  for (let beat = 0; beat <= lastBeat + 1e-6; beat += length) {
    length = changes.findLast((change) => change.beat <= beat + 1e-6)?.beats ?? length;
    measures.push({ beat, label: String(measures.length + 1) });
  }
  return measures;
}

const SHARP_TONICS = [0, 7, 2, 9, 4, 11, 6, 1];
function keyOf(found) {
  if (!found.key) return null;
  const { fifths, isMinor } = found.key;
  const major = fifths >= 0 ? SHARP_TONICS[fifths] : (12 * 7 + fifths * 7) % 12;
  return { tonic: (major + (isMinor ? 9 : 0)) % 12, mode: isMinor ? 'minor' : 'major', confidence: 1 };
}

function toPart({ name, notes, sounds }, { division, found, key }) {
  const sorted = [...notes].sort((a, b) => a.start - b.start || a.midi - b.midi);
  const pitches = sorted.map(({ midi }) => midi).sort((a, b) => a - b);
  const sound = sounds.get(notes[0].channel);
  const isGuitar = (sound >= GUITARS[0] && sound <= GUITARS[1]) || /guitar|gtr|ギター/i.test(name ?? '');
  const isGrand = !isGuitar && pitches[0] < MIDDLE_C - 5 && pitches.at(-1) > MIDDLE_C + 5;
  const isLow = pitches[pitches.length >> 1] < MIDDLE_C;
  const clefs = isGrand ? ['G', 'F'] : [isLow ? 'F' : 'G'];
  const measures = measuresUntil(sorted.at(-1).start / division, found.meters, division);
  const steps = [];
  for (const { midi, start, end } of sorted) {
    const beat = start / division;
    const [, letter, sign, octave] = /^([A-G])([♯♭]*)(-?\d+)$/.exec(spellNote(midi, key).letter);
    const note = {
      midi, letter, alter: sign.startsWith('♭') ? -sign.length : sign.length, diatonic: Number(octave) * 7 + LETTERS.indexOf(letter),
      staff: isGrand && midi < MIDDLE_C ? 1 : 0, beats: Math.max(0.25, (end - start) / division),
    };
    const last = steps.at(-1);
    if (last && beat - last.beat <= TOGETHER_BEATS) {
      if (!last.notes.some((other) => other.midi === midi)) last.notes.push(note);
    } else steps.push({ beat, measure: measures.findLastIndex((measure) => measure.beat <= beat + TOGETHER_BEATS), notes: [note] });
  }
  return { name, isExact: true, clefs: isGuitar ? [GUITAR_CLEF] : clefs.map((sign) => ({ sign, base: clefBase(sign) })), measures, steps };
}

export const isMidi = (bytes) => String.fromCharCode(...bytes.subarray(0, 4)) === 'MThd';

export function readMidi(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const division = view.getUint16(12);
  if (division === 0 || division >= 0x8000) throw new Error('This MIDI file has no beats');
  const found = { meters: [], key: null };
  const tracks = [];
  let at = 8 + view.getUint32(4);
  while (at + 8 <= bytes.length) {
    const end = Math.min(bytes.length, at + 8 + view.getUint32(at + 4));
    if (view.getUint32(at) === 0x4d54726b) tracks.push(readTrack(bytes, view, at + 8, end, found)); // "MTrk"
    at = end;
  }
  // Everything in one track: its channels are the parts.
  const sources = view.getUint16(8) === 0 && tracks.length
    ? [...new Set(tracks[0].notes.map(({ channel }) => channel))].map((id) => ({ name: null, sounds: tracks[0].sounds, notes: tracks[0].notes.filter(({ channel }) => channel === id) })) : tracks;
  const context = { division, found, key: keyOf(found) };
  const title = tracks[0]?.notes.length === 0 ? tracks[0].name : null;
  return { title, parts: sources.filter(({ notes }) => notes.length).map((source) => toPart(source, context)) };
}
