// A song as it is being heard: its chords so far and how loud it was, folded from what the listener reports. Pure.
import { LOUD_POINTS } from '../poster/posterSong.js';
import { sameSong } from '../song/schedule.js';

export const MIN_CHORDS = 4; // from here on there is something to draw
export const MIN_KEEP_S = 20; // shorter pieces are shown, but not kept
const LAST_CHORD_S = 2; // how long the newest chord counts for until it ends

/** lastId: chord changes up to this one belong to the song before. match: the song it turned out to be, once known. */
export const newTake = (id, startedAt, lastId = 0) => Object.freeze({ id, startedAt, lastId, chords: [], keyLabel: null, match: null });

/** The take with the chord changes it has not seen yet, each with the clock time it was heard (`at`); the same object when there is nothing new. */
export function addChanges(take, changes, keyLabel = null, at = Date.now()) {
  const fresh = changes.filter(({ id }) => id > take.lastId);
  if (fresh.length === 0) return take;
  return {
    ...take,
    lastId: fresh.at(-1).id,
    chords: [...take.chords, ...fresh.map(({ time, root, quality }) => ({ time, root, quality, at }))],
    keyLabel: keyLabel ?? take.keyLabel,
  };
}

/** When a matched song began, by the clock: the match says how far into the song it was. Never after its clip was taken. */
export function songBeganAt({ clipStartedAt, identifiedAt, position, song }) {
  if (position != null) return Math.min(clipStartedAt, identifiedAt - position * 1000);
  return clipStartedAt - (song.timecode ?? 0) * 1000;
}

const SAME_START_MS = 10_000;

/** Is this the same song as before? By name, or by when it began: one recording can be known under two names. */
export function isSameMatch(a, b) {
  if (sameSong(a.song, b.song)) return true;
  if (a.song.timecode == null || b.song.timecode == null) return false;
  return Math.abs(songBeganAt(a) - songBeganAt(b)) <= SAME_START_MS;
}

/** One take that turned out to hold two songs, cut at a clock time: [the song before, the song after]. */
export function splitTake(take, beganAt, id, match) {
  const isBefore = (chord) => chord.at <= beganAt;
  return [
    { ...take, chords: take.chords.filter(isBefore) },
    { ...newTake(id, Math.max(beganAt, take.startedAt), take.lastId), chords: take.chords.filter((chord) => !isBefore(chord)), match },
  ];
}

/** Levels taken once a second as at most `points` values from 0 to 1 (1 = the loudest). Null until there are two. */
export function levelCurve(levels, points = LOUD_POINTS) {
  const top = Math.max(0, ...levels);
  if (levels.length < 2 || top === 0) return null;
  const count = Math.min(points, levels.length);
  return Array.from({ length: count }, (_, i) => {
    const part = levels.slice(Math.floor((i * levels.length) / count), Math.floor(((i + 1) * levels.length) / count));
    return Math.round((part.reduce((sum, v) => sum + v, 0) / part.length / top) * 1000) / 1000;
  });
}

/** The take as the posters read it, or null while there are too few chords. */
export function takeSong(take, levels = []) {
  if (!take || take.chords.length < MIN_CHORDS) return null;
  const { chords } = take;
  const stripe = chords.map(({ time, root, quality }, i) => ({ root, quality, length: i + 1 < chords.length ? Math.max(0.1, chords[i + 1].time - time) : LAST_CHORD_S }));
  return {
    id: take.id, addedAt: take.startedAt, title: null, artist: null, stripe, keyLabel: take.keyLabel,
    loudness: levelCurve(levels), durationS: stripe.reduce((sum, { length }) => sum + length, 0),
  };
}

/** A whole file as the posters read it, from its chord chart, or null when it has too few chords. */
export function chartSong(id, addedAt, chart) {
  if (!chart || chart.segments.length < MIN_CHORDS) return null;
  return {
    id, addedAt, title: null, artist: null, stripe: chart.segments.map(({ root, quality, start, end }) => ({ root, quality, length: end - start })),
    keyLabel: chart.key?.label ?? null, loudness: chart.loudness ?? null, durationS: chart.segments.at(-1).end,
  };
}
