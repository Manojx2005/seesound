// Where in a chart a moment is. Apart from chart.js, which brings the chord model with it: the page needs only this.
/** Index of the segment playing at time t (binary search), or -1 before the first / in a gap. */
export function segmentIndexAt(segments, t) {
  let lo = 0;
  let hi = segments.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid].start <= t) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found >= 0 && t < segments[found].end ? found : -1;
}

/** Whole beats left before the next chord (at least 1), or null without a beat length. */
export function beatsUntil(segment, t, beatSeconds) {
  if (!segment || !(beatSeconds > 0)) return null;
  return Math.max(1, Math.ceil((segment.end - t) / beatSeconds - 0.05));
}
