// "Find the note": a note of the open score is shown on the staff, and the player finds it on the instrument's neck or the piano's keys.
import { isBowed, STRINGED } from '../learn/instruments.js';

export const QUESTIONS = 10;
const FRETS = 5;
export const KEYS = 24;
const STARS = [0.9, 0.6];

/** How far up the neck is shown: five frets, or the first position. */
export const neckFrets = (instrument) => (isBowed(instrument) ? STRINGED[instrument].span : FRETS);
const isOnNeck = (midi, instrument) => STRINGED[instrument].tuning.some((open) => midi >= open && midi <= open + neckFrets(instrument));

function shuffle(items, random) {
  const all = [...items];
  for (let i = all.length - 1; i > 0; i -= 1) {
    const at = Math.floor(random() * (i + 1));
    [all[i], all[at]] = [all[at], all[i]];
  }
  return all;
}

/** The two octaves of keys that hold the most of these notes, as their lowest C. */
function keysFor(notes) {
  const count = (from) => notes.filter(({ midi }) => midi >= from && midi < from + KEYS).length;
  return [...new Set(notes.map(({ midi }) => Math.floor(midi / 12) * 12))].sort((a, b) => a - b).reduce((best, from) => (count(from) > count(best) ? from : best));
}

/**
 * { questions: notes, never one twice in a row, lowest: null for the neck, or the first of the keys }. at: a note's pitch on
 * the board, which with a capo is lower than it sounds. A part that cannot be played low on the neck is asked on the keys.
 */
export function makeGame(steps, { instrument, capo = 0 }, random = Math.random) {
  const all = [...new Map(steps.flatMap(({ notes }) => notes).map((note) => [note.midi, { ...note, at: note.midi - capo }])).values()];
  const onNeck = STRINGED[instrument] ? all.filter(({ at }) => isOnNeck(at, instrument)) : [];
  const lowest = onNeck.length ? null : keysFor(all);
  const pool = onNeck.length ? onNeck : all.filter(({ midi }) => midi >= lowest && midi < lowest + KEYS);
  const questions = [];
  while (questions.length < QUESTIONS && (pool.length > 1 || !questions.length)) {
    const round = shuffle(pool, random);
    questions.push(...(round[0] === questions.at(-1) ? [...round.slice(1), round[0]] : round));
  }
  return { questions: questions.slice(0, QUESTIONS).map((note) => (lowest === null ? note : { ...note, at: note.midi })), lowest };
}

export const starsFor = (right, total) => 1 + STARS.filter((share) => right / total >= share).length;

/** Right answers in a row up to now. */
export function streakOf(reached, missed) {
  let count = 0;
  while (count < reached && !missed.has(reached - 1 - count)) count += 1;
  return count;
}
