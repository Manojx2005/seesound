// A chord chart for a whole audio file, worked out before it plays, so a learner sees the next
// chord coming. Runs the live harmony tracker over the decoded samples. Pure (no browser APIs).
import { keyFromChords } from '../harmony/chordKey.js';
import { harmonyColor } from '../harmony/colors.js';
import { createHarmonyTracker, trackerChord } from '../harmony/tracker.js';
import { chordPath } from '../sound/harmony/chord.js';
import { chordId, sameChord } from '../harmony/theory.js';

const CHUNK = 4096; // samples fed per push, like the capture worklet's chunks
const MIN_BEATS = 8; // fewer beats than this: no steady pulse, so use the twice-a-second ticks instead
const TICK_LAG_SECONDS = 0.6; // a tick's chord is a running average that trails the audio by about this much
const CHORD_LAG_SECONDS = 0.25; // causal window lag of the 10 Hz harmonic-peak chord stream
const MIN_SEGMENT_BEATS = 2; // shorter chords are merged into their neighbours (for beat-only fallback)
const MIN_CHORD_SECONDS = 0.35; // minimum chord duration in seconds (keeps 1-beat passing chords, drops blips)
const BEAT_SNAP_SECONDS = 0.18; // snap segment boundaries to a nearby beat when one is close
// Whole-file smoothing: the file is known in advance, so each frame's chord can be chosen knowing what follows.
export const OFFLINE = Object.freeze({
  changeScale: 4, // multiplies the learned chord-change costs (higher holds chords longer); tuned on 27 real songs
  lagSeconds: CHORD_LAG_SECONDS, // what is left of the analysis delay once the causal smoothing is gone
  isAllClear: false, // count every chord on the best path as clear, not only the confident ones
  minChordSeconds: MIN_CHORD_SECONDS, // shorter chords fold into their neighbour
});

const median = (values) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const kindField = (chord) => (chord?.kind === 'dim' ? { kind: 'dim' } : {});

/** Feed the whole file through the tracker; collect its beat, tick and 10 Hz chord events. */
export function trackFile(samples, sampleRate, { learned, mix } = {}) {
  const tracker = createHarmonyTracker({ sampleRate, learned, mix });
  const beats = [];
  const ticks = [];
  const chords = [];
  for (let start = 0; start < samples.length; start += CHUNK) {
    for (const event of tracker.push(samples.subarray(start, start + CHUNK))) {
      if (event.type === 'beat') beats.push(event);
      else if (event.type === 'tick') ticks.push(event);
      else if (event.type === 'chord') chords.push(event);
    }
  }
  return { beats, ticks, chords };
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
      segments.push({
        start: span.start, end: span.end, root: chord.root, quality: chord.quality,
        ...kindField(chord), label: chord.label, beats: 1,
      });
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

/** Build lag-compensated segments from the 10 Hz chord stream, keeping intro and 1-beat passing chords. */
function segmentsFromChords(chords, beats, beatSeconds, { lag = CHORD_LAG_SECONDS, minSeconds = MIN_CHORD_SECONDS } = {}) {
  const spans = chords.map((event, i) => {
    const prevTime = i > 0 ? chords[i - 1].time : Math.max(0, event.time - 0.1);
    const start = Math.max(0, prevTime - lag);
    const end = Math.max(start, event.time - lag);
    const clear = event.chord?.isClear ? event.chord : null;
    const prevClear = chords[i - 1]?.chord?.isClear ? chords[i - 1].chord : null;
    const nextClear = chords[i + 1]?.chord?.isClear ? chords[i + 1].chord : null;
    const bridged = clear ?? (prevClear && nextClear && sameChord(prevClear, nextClear) ? prevClear : null);
    return { start, end, chord: bridged };
  });
  const merged = joinSpans(spans);
  const kept = [];
  for (const seg of merged) {
    const last = kept.at(-1);
    const dur = seg.end - seg.start;
    if (last && (dur < minSeconds || sameChord(seg, last))) {
      kept[kept.length - 1] = { ...last, end: seg.end };
    } else if (dur >= minSeconds) {
      kept.push(seg);
    }
  }
  if (kept.length === 0 && merged.length > 0) kept.push(merged[0]);
  if (kept.length > 0 && kept[0].start <= 0.65) kept[0] = { ...kept[0], start: 0 };
  const beatTimes = beats.map((b) => b.time);
  for (let i = 0; i < kept.length - 1; i += 1) {
    const edge = kept[i].end;
    const near = beatTimes.find((t) => Math.abs(t - edge) <= BEAT_SNAP_SECONDS);
    if (near !== undefined && near > kept[i].start + 0.15 && near < kept[i + 1].end - 0.15) {
      kept[i] = { ...kept[i], end: near };
      kept[i + 1] = { ...kept[i + 1], start: near };
    }
  }
  return kept.map((seg) => ({
    ...seg,
    beats: beatSeconds > 0 ? Math.max(1, Math.round((seg.end - seg.start) / beatSeconds)) : seg.beats,
  }));
}

/** The 10 Hz chord stream re-chosen as one best path over the whole file (chordPath), in the tracker's shape. */
export function offlineChords(chords, options = OFFLINE) {
  const path = chordPath(chords.map((event) => event.candidates), undefined, options);
  let previous = null;
  return chords.map((event, i) => {
    const raw = path[i] && options.isAllClear ? { ...path[i], isClear: true } : path[i];
    const chord = trackerChord(raw, { prevChord: previous, key: event.key });
    previous = chord ?? previous;
    return { ...event, chord };
  });
}

/** The key heard for longest across the file (used when there are too few chords to tell it from them). */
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
export function chartFromEvents({ beats, ticks, chords = [] }, offline = OFFLINE) {
  const spans = rawSpans(beats, ticks);
  const beatSeconds = median(beats.slice(1).map((beat, i) => beat.time - beats[i].time));
  const canSmooth = Boolean(offline) && chords.length > 0 && chords.every((event) => event.candidates);
  const stream = canSmooth ? offlineChords(chords, offline) : chords;
  const timing = canSmooth ? { lag: offline.lagSeconds, minSeconds: offline.minChordSeconds } : {};
  const rawSegments = stream.length > 0 ? segmentsFromChords(stream, beats, beatSeconds, timing) : dropBlips(joinSpans(spans));
  const segments = rawSegments.map((segment) => ({ ...segment, color: harmonyColor(segment.root, segment.quality) }));
  const triads = segments.filter(({ kind }) => kind !== 'dim').map(({ root, quality, start, end }) => ({ root, quality, seconds: end - start }));
  return { segments, key: keyFromChords(triads, { isWholeSong: true }) ?? mainKey(spans), beatSeconds, beats: beats.map((beat) => beat.time) };
}

export const analyseChart = (samples, sampleRate, offline = OFFLINE) => chartFromEvents(trackFile(samples, sampleRate), offline);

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
