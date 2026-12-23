// A song without a sheet, to practise all the same: the chords heard in it, one step for every change, in the shape of a score.
import { chordPitchClasses } from '../learn/shapes.js';
import { spellNote } from '../sound/notes/spelling.js';
import { GUITAR_CLEF } from './tab.js';

const LETTERS = 'CDEFGAB';
const BEAT_SECONDS = 0.5; // of a song without a steady pulse
const GROUP = 4; // chords repeated together, and shown together when they are worth another try
const LEAST = 2; // chord changes, before there is something to practise
const LOW = 48; // the chord's notes are written from here up
const LAST_SECONDS = 4; // how long the last chord heard live is taken to last

const chordOf = ({ root, quality, kind }) => ({ root, quality, ...(kind ? { kind } : {}) });
const isSame = (a, b) => a.root === b.root && a.quality === b.quality && a.kind === b.kind;

function noteOf(midi, key, beats) {
  const [, letter, sign, octave] = /^([A-G])([♯♭]*)(-?\d+)$/.exec(spellNote(midi, key).letter);
  return { midi, diatonic: Number(octave) * 7 + LETTERS.indexOf(letter), letter, alter: sign.startsWith('♭') ? -sign.length : sign.length, staff: 0, beats };
}

function notesOf(chord, key, beats) {
  const [root, ...others] = chordPitchClasses(chord);
  return [LOW + root, ...others.map((pc) => LOW + root + ((pc - root + 12) % 12))].map((midi) => noteOf(midi, key, beats));
}

/**
 * chart: { segments: [{ start, end, root, quality, kind? }], key, beatSeconds }, as worked out from a recording. Returns a score
 * whose chords may be strummed as often as one likes (mayRepeat), with isSong and its tempo in beats a minute, or null when too few chords were heard. Its "bars" are groups of chords.
 */
export function songScore(chart, title) {
  const segments = (chart?.segments ?? []).filter((segment, i, all) => i === 0 || !isSame(segment, all[i - 1]));
  if (segments.length < LEAST) return null;
  const { key = null } = chart;
  const beatSeconds = chart.beatSeconds > 0 ? chart.beatSeconds : BEAT_SECONDS;
  const beatOf = (seconds) => Math.round((seconds - segments[0].start) / beatSeconds);
  let last = -1;
  const beats = segments.map(({ start }) => { last = Math.max(last + 1, beatOf(start)); return last; }); // each has a beat of its own
  const end = Math.max(last + 1, beatOf(chart.segments.at(-1).end));
  const steps = segments.map((segment, i) => {
    const length = (beats[i + 1] ?? end) - beats[i];
    return { beat: beats[i], measure: Math.floor(i / GROUP), notes: notesOf(segment, key, length), mayRepeat: true };
  });
  const measures = steps.flatMap(({ beat, measure }, i) => (i % GROUP ? [] : [{ beat, label: String(measure + 1) }]));
  const chords = segments.map((segment, i) => ({ beat: beats[i], chord: chordOf(segment) }));
  return { title, isSong: true, tempo: 60 / beatSeconds, parts: [{ name: null, clefs: [GUITAR_CLEF], measures, steps, chords, key, isNamed: true, isExact: true }] };
}

/** The same from chords as they were heard, one after another: [{ time, root, quality }]. bpm: null when no pulse was found. */
export function heardChart(changes, { key = null, bpm = null } = {}) {
  return {
    key, beatSeconds: bpm > 0 ? 60 / bpm : 0,
    segments: changes.map((change, i) => ({ ...chordOf(change), start: change.time, end: changes[i + 1]?.time ?? change.time + LAST_SECONDS })),
  };
}
