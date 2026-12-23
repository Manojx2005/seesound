// One part out of a score for several: the tune, wherever it goes, moved to where a guitar plays it, and the chords of everybody.
import { spellNote } from '../sound/notes/spelling.js';
import { barChords } from './barChords.js';
import { writtenPitch } from './capoSheet.js';
import { areChords } from './chordNames.js';
import { transposeChord } from '../learn/capo.js';
import { guessSound } from './soundsAs.js';
import { GUITAR_CLEF } from './tab.js';

const LETTERS = 'CDEFGAB';
const SINGS = /voice|vocal|vox|melod|lead|sing|tenor$|soprano$|solo|歌|うた|ボーカル|ヴォーカル|メロディ|旋律/i;
const FOLLOWS = /drum|perc|bass|cymbal|tuba|timpani|contrabass|ドラム|パーカッション|ベース/i;
const REST_BARS = 2; // this many bars without the tune, and another part takes it over
const LOWEST = 40; // of a guitar
const HIGHEST = 79; // the 15th fret: higher is hard to reach
const COMFORT = 64; // the middle of the tune is moved near it
const SLACK = 0.01;
const BARS_A_NAME = 6; // fewer names than one in so many bars are rehearsal letters

const mean = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0);
const topOf = ({ notes }) => notes.reduce((top, note) => (note.midi > top.midi ? note : top));

/** The parts as they sound, of which one hand is taken on two staves: the upper has the tune. */
function voicesIn(score) {
  return score.parts.map((part, index) => {
    const shift = guessSound(part, { isPrinted: Boolean(score.isPrinted) })?.shift ?? 0;
    const upper = part.clefs.length > 1 && part.steps.some(({ notes }) => notes.some(({ staff }) => staff === 0)) ? 0 : null;
    const all = part.steps.map((step) => ({ ...step, notes: step.notes.map((note) => ({ ...note, midi: note.midi + shift })) }));
    const steps = all.map((step) => ({ ...step, notes: upper === null ? step.notes : step.notes.filter(({ staff }) => staff === upper) })).filter(({ notes }) => notes.length);
    return { part, index, shift, all, steps };
  });
}

/** How much a part is like a tune: named so, not a piano's two staves, one note at a time, moving about, above the others, and there most of the time. */
function tuneScore({ part, steps }, measures) {
  if (!steps.length) return -Infinity;
  const tops = steps.map((step) => topOf(step).midi);
  const moves = tops.slice(1).map((midi, i) => Math.abs(midi - tops[i]));
  const bars = new Set(steps.map(({ measure }) => measure)).size / measures.length;
  const alone = mean(steps.map(({ notes }) => (notes.length === 1 ? 1 : 0)));
  const steady = mean(moves.map((move) => (move === 0 ? 0 : move <= 4 ? 1 : 0.3)));
  const name = part.name ?? '';
  return (SINGS.test(name) ? 2.5 : 0) - (FOLLOWS.test(name) ? 2 : 0) - (part.clefs.length > 1 ? 1 : 0) + 1.5 * bars + 0.6 * alone + 0.8 * steady + Math.min(0.8, Math.max(-0.8, (mean(tops) - 62) / 15));
}

/** Which voice has the tune in each bar: the best one, and in its long rests the next best that plays there. */
function tuneBars(voices, measures) {
  const ranked = voices.map((voice) => ({ voice, score: tuneScore(voice, measures) })).filter(({ score }) => score > -Infinity).sort((a, b) => b.score - a.score).map(({ voice }) => voice);
  const has = new Map(ranked.map((voice) => [voice, new Set(voice.steps.map(({ measure }) => measure))]));
  const [first, ...others] = ranked;
  const bars = measures.map(() => first);
  for (let from = 0; from < measures.length;) {
    if (has.get(first).has(from)) { from += 1; continue; }
    let to = from;
    while (to < measures.length && !has.get(first).has(to)) to += 1;
    if (to - from >= REST_BARS) {
      const count = (voice) => { let sum = 0; for (let bar = from; bar < to; bar += 1) sum += has.get(voice).has(bar) ? 1 : 0; return sum; };
      const other = others.filter(({ part }) => !FOLLOWS.test(part.name ?? '')).reduce((best, voice) => (count(voice) > (best ? count(best) : 0) ? voice : best), null);
      if (other) for (let bar = from; bar < to; bar += 1) bars[bar] = other;
    }
    from = to;
  }
  return { bars, first };
}

/** Octaves a stretch of the tune is moved by, all of it alike, so its steps stay as they are. */
function octavesFor(midis) {
  const cost = (by) => midis.reduce((sum, midi) => sum + (midi + by < LOWEST || midi + by > HIGHEST ? 10 : 0), 0) + Math.abs(mean(midis) + by - COMFORT) / 12;
  return [0, -12, 12, -24, 24, -36].reduce((best, by) => (cost(by) < cost(best) - SLACK ? by : best));
}

function written(midi, key) {
  const [, letter, sign, octave] = /^([A-G])([♯♭]*)(-?\d+)$/.exec(spellNote(midi, key).letter);
  return { midi, diatonic: Number(octave) * 7 + LETTERS.indexOf(letter), letter, alter: sign.startsWith('♭') ? -sign.length : sign.length };
}

/** Beats added up bar by bar drift a little (20.9999). */
const tidy = ({ beat, chord }) => ({ beat: Math.round(beat * 960) / 960, chord });

/** The chords somebody wrote into the score, as they sound; or worked out from what everybody plays together. */
function chordsOfAll(voices, measures) {
  const guess = barChords(together(voices), measures);
  const named = voices.filter(({ part }) => areChords(part.chords) && part.chords.length * BARS_A_NAME >= measures.length).toSorted((a, b) => b.part.chords.length - a.part.chords.length)[0];
  if (!named) return { key: guess.key, chords: guess.chords.map(tidy), isNamed: false };
  const own = named.all.find(({ notes }) => notes.length)?.notes[0];
  const shift = own ? own.midi - writtenPitch(own) : named.shift;
  // Octaves change nothing; a trumpet's chords are written for the trumpet.
  return { key: guess.key, chords: named.part.chords.map(({ beat, chord }) => tidy({ beat, chord: transposeChord(chord, ((-shift % 12) + 12) % 12) })).toSorted((a, b) => a.beat - b.beat), isNamed: true };
}

/** What all pitched parts play, moment by moment. */
function together(voices) {
  const at = new Map();
  for (const { part, all } of voices) {
    if (/drum|perc|cymbal|ドラム|パーカッション/i.test(part.name ?? '')) continue;
    for (const { beat, measure, notes } of all) {
      const id = Math.round(beat * 960);
      if (!at.has(id)) at.set(id, { beat, measure, notes: [] });
      at.get(id).notes.push(...notes);
    }
  }
  return [...at.values()].sort((a, b) => a.beat - b.beat);
}

/**
 * A score for several instruments as one guitar can play it, in the shape of a part, or null when there is nothing to choose.
 * chords: as they sound. from: which parts the tune was taken from, the main one first.
 */
export function onePlayerPart(score) {
  if (score.parts.length < 2) return null;
  const voices = voicesIn(score).filter(({ steps }) => steps.length);
  if (voices.length < 2) return null;
  const measures = voices.map(({ part }) => part.measures).reduce((most, own) => (own.length > most.length ? own : most));
  const { bars, first } = tuneBars(voices, measures);
  const { key, chords, isNamed } = chordsOfAll(voices, measures);
  const octaves = new Map([...new Set(bars)].map((voice) => [voice, octavesFor(voice.steps.filter(({ measure }) => bars[measure] === voice).map((step) => topOf(step).midi))]));
  const steps = bars.flatMap((voice, bar) => voice.steps.filter(({ measure }) => measure === bar).map((step) => {
    const top = topOf(step);
    return { beat: step.beat, measure: bar, notes: [{ ...written(top.midi + octaves.get(voice), key), staff: 0, beats: top.beats }] };
  })).sort((a, b) => a.beat - b.beat);
  if (!steps.length) return null;
  return { name: null, clefs: [GUITAR_CLEF], measures, steps, chords, key, isNamed, isExact: true, isOnePlayer: true, from: [first.index, ...new Set(bars.map(({ index }) => index).filter((index) => index !== first.index))] };
}
