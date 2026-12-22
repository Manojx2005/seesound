// Lightweight harmony and melody runner for the AR view: feeds chunks into the harmony tracker
// and periodic spectral melody estimator without ML workers.
import { toDbfs } from '../audio/loudness.js';
import { rms } from '../audio/resample.js';
import { createRingBuffer } from '../audio/ringBuffer.js';
import { createHarmonyTracker } from '../harmony/tracker.js';
import { MELODY, estimateMelody, initialMelodyState, nextMelody } from './melody.js';
import { createMusicDetector } from './musicDetector.js';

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

export function createHarmonyRun({
  sampleRate,
  enableMelody = true,
  now = () => performance.now(),
  createTracker = createHarmonyTracker,
}) {
  const tracker = createTracker({ sampleRate });
  const music = createMusicDetector();
  const silentThreshold = sampleRate * SILENT_SECONDS;
  const melodyRing = enableMelody ? createRingBuffer(Math.ceil(sampleRate * MELODY.windowSeconds)) : null;
  const melodyMinSamples = Math.ceil((sampleRate * MELODY.minDurationMs) / 1000);
  let state = freshState();

  function freshState() {
    return {
      silentSamples: 0, leads: [], levelDb: -Infinity, processMs: 0, chunks: 0,
      sinceMelodyMs: 0, melodyMs: 0, melodyChecks: 0, melodyState: initialMelodyState,
    };
  }

  function updateMelody(chunk, afterPush) {
    if (!melodyRing) return { melodyState: state.melodyState, sinceMelodyMs: 0, melodyMs: 0, melodyChecks: 0 };
    melodyRing.push(chunk);
    const since = state.sinceMelodyMs + (chunk.length / sampleRate) * 1000;
    if (since < MELODY.everyMs || melodyRing.size < melodyMinSamples) {
      return { melodyState: state.melodyState, sinceMelodyMs: since, melodyMs: state.melodyMs, melodyChecks: state.melodyChecks };
    }
    const t0 = now();
    const estimate = estimateMelody(melodyRing.latest(melodyRing.size), sampleRate);
    const melodyState = nextMelody(state.melodyState, estimate, afterPush);
    const dt = Math.max(0, now() - t0);
    const melodyMs = state.melodyChecks === 0 ? dt : state.melodyMs + EMA_ALPHA * (dt - state.melodyMs);
    return { melodyState, sinceMelodyMs: 0, melodyMs, melodyChecks: state.melodyChecks + 1 };
  }

  function push(chunk, quality) {
    const start = now();
    const trackerEvents = tracker.push(chunk);
    music.hear(chunk);
    trackerEvents.forEach((event) => music.push(event));
    // Background noise (talk, a fan, claps) must not move the chord cards or flash the light: until the sound is
    // judged to be music, its chords and beats are dropped. Ticks (tempo, key) still pass.
    const rawEvents = music.isMusic ? trackerEvents : trackerEvents.filter((event) => event.type === 'tick');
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
    const mel = updateMelody(chunk, afterPush);
    const duration = Math.max(0, now() - start);
    const processMs = state.chunks === 0 ? duration : state.processMs + EMA_ALPHA * (duration - state.processMs);
    state = { silentSamples, leads, levelDb, processMs, chunks: state.chunks + 1, ...mel };
    const isSilent = silentSamples >= silentThreshold;
    return { events, levelDb, isSilent, isMusic: music.isMusic && !isSilent, melody: mel.melodyState.current };
  }

  function reset() {
    tracker.reset();
    music.reset();
    melodyRing?.clear();
    state = freshState();
  }

  function stats() {
    return {
      levelDb: state.levelDb,
      processMs: state.processMs,
      melodyMs: state.melodyMs,
      chunks: state.chunks,
      leadMs: median(state.leads),
      isMusic: music.isMusic,
      musicShares: music.shares(),
    };
  }

  return { push, reset, stats };
}
