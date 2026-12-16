// Practice helpers for a charted audio file: slow it down, loop a phrase. Pure, no React.

export const SPEEDS = Object.freeze([0.5, 0.75, 1]);
export const LOOP_CHORDS = 4; // a phrase: the chord now and the three after it

/** The loop to practise from chord `index`: up to LOOP_CHORDS chords, as { start, end } in seconds. Null if none. */
export function loopRegion(segments, index, length = LOOP_CHORDS) {
  if (!segments?.length || index < 0 || index >= segments.length) return null;
  const last = segments[Math.min(segments.length - 1, index + length - 1)];
  const start = segments[index].start;
  return last.end > start ? { start, end: last.end } : null;
}

/** Where playback should jump to, or null to carry on: back to the loop start once it passes the end. */
export function loopJump(time, region) {
  if (!region) return null;
  return time >= region.end || time < region.start - 0.25 ? region.start : null;
}
