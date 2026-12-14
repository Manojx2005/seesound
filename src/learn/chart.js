// A chord chart for a whole audio file, worked out before it plays, so a learner sees the next
// chord coming. Runs the live harmony tracker over the decoded samples. Pure (no browser APIs).
import { harmonyColor } from '../harmony/colors.js';
import { createHarmonyTracker } from '../harmony/tracker.js';
import { chordId, sameChord } from '../harmony/theory.js';

const CHUNK = 4096; // samples fed per push, like the capture worklet's chunks
const MIN_BEATS = 8; // fewer beats than this: no steady pulse, so use the twice-a-second ticks instead
const TICK_LAG_SECONDS = 0.6; // a tick's chord is a running average that trails the audio by about this much
const MIN_SEGMENT_BEATS = 2; // shorter chords are merged into their neighbours (the same rule as the live view)

const median = (values) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** Feed the whole file through the tracker; collect its beat and tick events. */
export function trackFile(samples, sampleRate) {
  const tracker = createHarmonyTracker({ sampleRate });
  const beats = [];
  const ticks = [];
  for (let start = 0; start < samples.length; start += CHUNK) {
    for (const event of tracker.push(samples.subarray(start, start + CHUNK))) {
      if (event.type === 'beat') beats.push(event);
      else if (event.type === 'tick') ticks.push(event);
    }
  }
  return { beats, ticks };
}

/** Spans of one chord each: a beat's chord covers the time since the previous beat. */
function rawSpans(beats, ticks) {
  if (beats.length >= MIN_BEATS) {
    return beats.slice(1).map((beat, i) => ({ start: beats[i].time, end: beat.time, chord: beat.chord, key: beat.key }));
  }
  return ticks.slice(1).map((tick, i) => ({
    start: Math.max(0, ticks[i].time - TICK_LAG_SECONDS), end: Math.max(0, tick.time - TICK_LAG_SECONDS), chord: tick.chord, key: tick.key,
  }));
}

/** Join neighbouring spans with the same clear chord; unclear spans extend the chord before them. */
function joinSpans(spans) {
  const segments = [];
  for (const span of spans) {
    const chord = span.chord?.isClear ? span.chord : null;
    const last = segments.at(-1);
    if (last && (!chord || sameChord(chord, last))) {
      segments[segments.length - 1] = { ...last, end: span.end, beats: last.beats + 1 };
    } else if (chord) {
      segments.push({ start: span.start, end: span.end, root: chord.root, quality: chord.quality, label: chord.label, beats: 1 });
    }
  }
  return segments;
}

/** Fold chords shorter than MIN_SEGMENT_BEATS into the chord before them, then re-join equal neighbours. */
function dropBlips(segments) {
  const kept = [];
  for (const segment of segments) {
    const last = kept.at(-1);
    if (last && (segment.beats < MIN_SEGMENT_BEATS || sameChord(segment, last))) {
      kept[kept.length - 1] = { ...last, end: segment.end, beats: last.beats + segment.beats };
    } else {
      kept.push(segment);
    }
  }
  return kept;
}

/** The key heard for longest across the file. */
function mainKey(spans) {
  const time = new Map();
  for (const { key, start, end } of spans) {
    if (!key) continue;
    const id = chordId({ root: key.tonic, quality: key.mode });
    time.set(id, { key, seconds: (time.get(id)?.seconds ?? 0) + (end - start) });
  }
  return [...time.values()].sort((a, b) => b.seconds - a.seconds)[0]?.key ?? null;
}

/**
 * { segments: [{ start, end, root, quality, label, color, beats }], key, beatSeconds, beats: [times] }
 * from tracker events. Exported separately so it can be tested without audio.
 */
export function chartFromEvents({ beats, ticks }) {
  const spans = rawSpans(beats, ticks);
  const segments = dropBlips(joinSpans(spans)).map((segment) => ({ ...segment, color: harmonyColor(segment.root, segment.quality) }));
  const beatSeconds = median(beats.slice(1).map((beat, i) => beat.time - beats[i].time));
  return { segments, key: mainKey(spans), beatSeconds, beats: beats.map((beat) => beat.time) };
}

export const analyseChart = (samples, sampleRate) => chartFromEvents(trackFile(samples, sampleRate));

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
