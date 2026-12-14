// Lightweight harmony tracking runner for the AR view: feeds chunks into the harmony tracker,
// computes beat flash timestamps, silence state, and timing stats without ML workers.
import { toDbfs } from '../audio/loudness.js';
import { rms } from '../audio/resample.js';
import { createHarmonyTracker } from '../harmony/tracker.js';

const SILENCE_DBFS = -68;
const SILENT_SECONDS = 1;
const LEAD_HISTORY = 16;
const EMA_ALPHA = 0.2;

/** Median of a finite numeric array, or null when empty. */
export function median(values) {
  const finite = values.filter(Number.isFinite);
  if (finite.length === 0) return null;
  const sorted = [...finite].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function createHarmonyRun({ sampleRate, now = () => performance.now(), createTracker = createHarmonyTracker }) {
  const tracker = createTracker({ sampleRate });
  const silentThreshold = sampleRate * SILENT_SECONDS;
  let state = freshState();

  function freshState() {
    return { silentSamples: 0, leads: [], levelDb: -Infinity, processMs: 0, chunks: 0 };
  }

  function push(chunk, quality) {
    const start = now();
    const rawEvents = tracker.push(chunk);
    const afterPush = now();
    const receivedAt = quality?.presentAt ?? afterPush;
    const elapsed = tracker.elapsed();
    let leads = state.leads;
    const events = rawEvents.map((event) => {
      if (event.type !== 'beat') return event;
      const flashAt = receivedAt + (event.time - elapsed) * 1000;
      leads = [...leads, flashAt - afterPush].slice(-LEAD_HISTORY);
      return { ...event, flashAt };
    });
    const levelDb = toDbfs(rms(chunk));
    const silentSamples = levelDb < SILENCE_DBFS ? state.silentSamples + chunk.length : 0;
    const duration = Math.max(0, now() - start);
    const processMs = state.chunks === 0 ? duration : state.processMs + EMA_ALPHA * (duration - state.processMs);
    state = { silentSamples, leads, levelDb, processMs, chunks: state.chunks + 1 };
    return { events, levelDb, isSilent: silentSamples >= silentThreshold };
  }

  function reset() {
    tracker.reset();
    state = freshState();
  }

  function stats() {
    return { levelDb: state.levelDb, processMs: state.processMs, chunks: state.chunks, leadMs: median(state.leads) };
  }

  return { push, reset, stats };
}
