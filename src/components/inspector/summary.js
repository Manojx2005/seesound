// "In plain words": the few things a listener wants to know, read from the lens history. Pure, no React.
import { rankPresent } from './overview.js';

export const SUMMARY_WINDOW_S = 6; // style, tempo and feel are averaged over this much recent sound
export const CHORD_WINDOW_S = 12; // recent chords shown
export const CHORDS_SHOWN = 4;
export const INSTRUMENTS_SHOWN = 3;
const MIN_CONF = 0.35; // readings less sure than this are left out
// …except the key: its confidence is the gap to the runner-up key (often 0.05), not a 0–1 certainty, so any
// reported key is shown, as in the detailed readings below.
const MIN_CONF_BY_ID = Object.freeze({ 'harmony.key': 0 });
const FEEL_DEADBAND = 0.08; // valence/arousal this close to 0 reads as neither

/** Plain word for a tempo in BPM. */
export function paceOf(bpm) {
  if (bpm < 76) return 'slow';
  if (bpm < 108) return 'moderate';
  if (bpm < 132) return 'upbeat';
  return 'fast';
}

/** Plain word for valence (sad ↔ happy) and arousal (calm ↔ energetic), each −1..1. */
export function feelOf(valence, arousal) {
  if (Math.abs(valence) < FEEL_DEADBAND && Math.abs(arousal) < FEEL_DEADBAND) return 'neutral';
  if (valence >= 0) return arousal >= 0 ? 'bright' : 'warm';
  return arousal >= 0 ? 'tense' : 'sad';
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** Sure readings of one parameter within the last `seconds`, as raw values (oldest first). */
function recentRaw(history, id, seconds) {
  const end = history.at(-1)?.frame.t;
  if (end === undefined) return [];
  return history
    .filter(({ frame }) => frame.t >= end - seconds * 1000)
    .map(({ frame }) => frame.params[id])
    .filter((reading) => reading && reading.raw !== null && reading.raw !== undefined
      && reading.conf >= (MIN_CONF_BY_ID[id] ?? MIN_CONF))
    .map((reading) => reading.raw);
}

/** A lens chord label as people write it: 'C major' → 'C', 'A minor' → 'Am', 'C major/B' → 'C/B'; 'Cmaj7' stays. */
export const chordName = (label) => label.replace(' major', '').replace(' minor', 'm');

/** Recent chords with repeats collapsed: C C G G Am → C · G · Am, the last CHORDS_SHOWN of them. */
function recentChords(history) {
  const labels = recentRaw(history, 'harmony.chord', CHORD_WINDOW_S).map((chord) => chord.label).filter(Boolean).map(chordName);
  return labels.filter((label, i) => label !== labels[i - 1]).slice(-CHORDS_SHOWN);
}

/**
 * What the music is, in a listener's terms. Every field is null (or empty) until there is a sure reading, so the
 * card can show a placeholder of the same size instead of a wrong guess.
 */
export function plainSummary(history, instrumentParams = []) {
  const genres = recentRaw(history, 'style.genre', SUMMARY_WINDOW_S).map((genre) => genre.top).filter(Boolean);
  const keys = recentRaw(history, 'harmony.key', SUMMARY_WINDOW_S).map((key) => key.label).filter(Boolean);
  const bpms = recentRaw(history, 'rhythm.tempo', SUMMARY_WINDOW_S).map((tempo) => tempo.bpm).filter(Number.isFinite);
  const valence = recentRaw(history, 'affect.valence', SUMMARY_WINDOW_S).filter(Number.isFinite);
  const arousal = recentRaw(history, 'affect.arousal', SUMMARY_WINDOW_S).filter(Number.isFinite);
  const bpm = bpms.length ? Math.round(median(bpms)) : null;
  return {
    style: genres.at(-1) ?? null,
    key: keys.at(-1) ?? null,
    tempo: bpm === null ? null : { bpm, pace: paceOf(bpm) },
    feel: valence.length && arousal.length ? feelOf(mean(valence), mean(arousal)) : null,
    instruments: rankPresent(history, instrumentParams, INSTRUMENTS_SHOWN).map(({ param }) => param),
    chords: recentChords(history),
  };
}
