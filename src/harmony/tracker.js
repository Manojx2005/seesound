// Live harmony and beat tracking. Feed it the capture worklet's mono chunks;
// it returns events as they happen:
//   { type: 'beat', time, bpm, chord, key }  one per beat; chord = what sounded since the last beat
//   { type: 'tick', time, bpm, chord, key }  about twice a second; chord = what sounds now
//   { type: 'chord', time, chord }            about ten a second, from the harmonic-peak chord analysis
// time is in seconds of audio since the start (or the last reset). bpm/chord/key may be null.
//
// Pipeline: decimate to ~11–12 kHz → every 256 samples (~21 ms) a short FFT for onsets
// (spectral flux) and every other hop a long FFT for chroma → tempo + phase from the
// last 8 s of onsets → beats predicted ahead; key from chroma. Chords come from the harmonic-peak
// analysis (src/sound/harmony): overtones removed, bass weighted, smoothed over ~1 s, far more accurate than
// chroma templates on low, quiet and noisy input (tests/harmonyHeld.test.js).
// Internal buffers are private and reused for speed (this runs ~47 times a second).
import { fftRotations, hannWindow, magnitudeSpectrum } from '../audio/fft.js';
import { DEFAULT_LOUDNESS, fromDbfs } from '../audio/loudness.js';
import { logCompress, spectralFlux } from '../rhythm/onset.js';
import { estimateTempo } from '../rhythm/tempo.js';
import { energyNearBeat } from '../rhythm/grid.js';
import { estimateMeter } from '../rhythm/meter.js';
import { createHarmonyAnalysis } from '../sound/harmony/analysis.js';
import { chordLabel } from './chords.js';
import { PITCH_NAMES, chromaFromSpectrum, chromaMap, normalizeChroma } from './chroma.js';
import { estimateKey } from './key.js';

export const TRACKER = Object.freeze({
  targetRate: 11025, // analysis rate: the input is decimated by a whole factor to about this
  hop: 256, // samples between frames (~21 ms)
  onsetSize: 1024, // short window: sharp onsets
  chromaSize: 4096, // long window: fine pitch resolution (~3 Hz)
  chromaEveryHops: 2,
  tempoEveryHops: 24, // re-estimate tempo and phase (and send a tick) about every 0.5 s
  historySeconds: 8, // onset history for tempo
  minHistorySeconds: 3, // no beats before this much audio
  keyTauSeconds: 12, // the key changes slowly
  lookaheadSeconds: 0.06, // announce a beat this early, to make up for capture and analysis delay
  silenceLevel: 0.0004, // RMS (≈ −68 dBFS) below which a chroma frame is ignored
  levelTauSeconds: 3, // onsets are measured on input levelled to DEFAULT_LOUDNESS, adapting this slowly…
  minOnsetStrength: 0.02, // …so this mean onset strength means real hits (a held chord stays near 0.005)
});

// The live views colour by major/minor; richer qualities fold into the nearer of the two.
const MAJOR_OR_MINOR = Object.freeze({
  major: 'major', minor: 'minor', 7: 'major', maj7: 'major', m7: 'minor', dim: 'minor', aug: 'major',
  sus2: 'major', sus4: 'major', 5: 'major',
});
const NEUTRAL_QUALITIES = new Set(['5', 'sus2', 'sus4']);
const MINOR_DEGREES = Object.freeze({ major: new Set([2, 4, 9, 11]), minor: new Set([0, 2, 5]) });

function resolvedQuality(chord, { prevChord = null, key = null } = {}) {
  if (NEUTRAL_QUALITIES.has(chord.quality)) {
    if (prevChord && prevChord.root === chord.root) return prevChord.quality;
    if (key) {
      const degree = (chord.root - key.tonic + 12) % 12;
      return MINOR_DEGREES[key.mode]?.has(degree) ? 'minor' : 'major';
    }
  }
  return MAJOR_OR_MINOR[chord.quality] ?? 'major';
}

/** The analysis chord in the tracker's shape: { root, quality: 'major'|'minor', kind, score, isClear, label, detail, bass }. */
export function trackerChord(chord, context = {}) {
  if (!chord) return null;
  const quality = resolvedQuality(chord, context);
  const label = chord.quality === 'dim' ? `${PITCH_NAMES[chord.root]} diminished` : chordLabel({ root: chord.root, quality });
  return {
    root: chord.root, quality, kind: chord.quality, score: chord.score, isClear: Boolean(chord.isClear),
    label, detail: chord.symbol ?? null, bass: chord.bass ?? null,
  };
}

/** A fixed-size sample history with in-order copies of its latest values. */
function createWindowBuffer(size) {
  const data = new Float32Array(size);
  let write = 0;
  let filled = 0;
  return {
    push(value) {
      data[write] = value;
      write += 1;
      if (write === size) write = 0;
      if (filled < size) filled += 1;
    },
    /** Copies the latest out.length samples into out (oldest first). */
    copyLatest(out) {
      const start = (write - out.length + size) % size;
      const first = Math.min(out.length, size - start);
      out.set(data.subarray(start, start + first));
      out.set(data.subarray(0, out.length - first), first);
      return out;
    },
    has: (count) => filled >= count,
    clear() { write = 0; filled = 0; },
  };
}

function rmsOf(frame) {
  let sum = 0;
  for (let i = 0; i < frame.length; i += 1) sum += frame[i] * frame[i];
  return Math.sqrt(sum / frame.length);
}
const emaAlpha = (stepSeconds, tauSeconds) => 1 - Math.exp(-stepSeconds / tauSeconds);
const mean = (values) => values.reduce((a, b) => a + b, 0) / (values.length || 1);
const TARGET_LEVEL = fromDbfs(DEFAULT_LOUDNESS.targetDbfs);
const MAX_GAIN = fromDbfs(DEFAULT_LOUDNESS.maxGainDb);

export function createHarmonyTracker({ sampleRate, config = TRACKER, measure = (_, task) => task(), learned, mix }) {
  const factor = Math.max(1, Math.round(sampleRate / config.targetRate));
  const rate = sampleRate / factor;
  const frameRate = rate / config.hop;
  const lookaheadFrames = config.lookaheadSeconds * frameRate;
  const maxHistory = Math.round(config.historySeconds * frameRate);
  const minHistory = Math.round(config.minHistorySeconds * frameRate);
  const chromaStep = config.chromaEveryHops / frameRate;
  const keyAlpha = emaAlpha(chromaStep, config.keyTauSeconds);
  const levelAlpha = emaAlpha(1 / frameRate, config.levelTauSeconds);

  const samples = createWindowBuffer(config.chromaSize);
  const onsetFrame = new Float32Array(config.onsetSize);
  const chromaFrame = new Float32Array(config.chromaSize);
  const onsetWindow = hannWindow(config.onsetSize);
  const chromaWindow = hannWindow(config.chromaSize);
  const onsetRotations = fftRotations(config.onsetSize);
  const chromaRotations = fftRotations(config.chromaSize);
  const map = chromaMap(config.chromaSize, rate);

  let s; // all mutable state, so reset() is one assignment
  const fresh = () => ({
    decimateSum: 0, decimateCount: 0, sinceHop: 0, frame: 0,
    previousLog: null, envelope: [], level: null,
    keyChroma: new Float64Array(12), chordKey: null, chord: null, analysis: createHarmonyAnalysis(sampleRate, { ...(learned !== undefined ? { learned } : {}), ...(mix ? { mix } : {}) }),
    key: null, beat: null, lastEmitted: null, strengthQueue: [], energy: [], hopEnergy: 0,
  });
  s = fresh();

  const ema = (target, raw, alpha) => { for (let pc = 0; pc < 12; pc += 1) target[pc] += alpha * (raw[pc] - target[pc]); };

  function analyseOnset() {
    if (!samples.has(config.onsetSize)) return;
    samples.copyLatest(onsetFrame);
    const frameLevel = rmsOf(onsetFrame);
    s.level = s.level === null ? frameLevel : s.level + levelAlpha * (frameLevel - s.level);
    const gain = s.level > 0 ? Math.min(MAX_GAIN, TARGET_LEVEL / s.level) : 1;
    const spectrum = magnitudeSpectrum(onsetFrame, onsetWindow, onsetRotations);
    for (let i = 0; i < spectrum.length; i += 1) spectrum[i] *= gain;
    const logMagnitudes = logCompress(spectrum);
    s.envelope.push(s.previousLog ? spectralFlux(s.previousLog, logMagnitudes) : 0);
    if (s.envelope.length > maxHistory) s.envelope.shift();
    s.previousLog = logMagnitudes;
  }

  function analyseChroma() {
    if (s.frame % config.chromaEveryHops !== 0 || !samples.has(config.chromaSize)) return;
    samples.copyLatest(chromaFrame);
    // Silence still decays the averages, so a stopped song fades out instead of lingering.
    const raw = rmsOf(chromaFrame) < config.silenceLevel ? new Float64Array(12) : chromaFromSpectrum(magnitudeSpectrum(chromaFrame, chromaWindow, chromaRotations), map);
    ema(s.keyChroma, raw, keyAlpha);
  }

  /** Re-estimate tempo and phase; the next beat is the first predicted one not yet announced. */
  function updateTempo() {
    const isPulsing = s.envelope.length >= minHistory && mean(s.envelope) >= config.minOnsetStrength;
    const dynamics = s.energy.slice(-s.envelope.length);
    const tempo = isPulsing ? measure('tempo and grid', () => estimateTempo(s.envelope, frameRate, undefined, dynamics)) : null;
    if (!tempo) {
      s.beat = null;
      return;
    }
    // Spectral flux compares trailing windows. Move the grid back by one hop
    // to compensate for the time between a transient and its flux peak.
    const lastBeat = s.frame - (s.envelope.length - 1 - tempo.phase) - 1;
    const notBefore = Math.max(s.lastEmitted === null ? -Infinity : s.lastEmitted + tempo.period / 2, s.frame + lookaheadFrames - 1);
    let next = lastBeat;
    while (next <= notBefore) next += tempo.period;
    s.beat = { ...tempo, next, peakScale: measure('beat strength', () => energyNearBeat(s.energy, 0, s.energy.length)) };
  }

  function measureAnnouncedBeat(events) {
    const onset = s.strengthQueue[0];
    if (!onset || s.frame < onset.at + 2) return;
    s.strengthQueue.shift();
    const index = s.energy.length - 1 + onset.at - s.frame;
    if (onset.peakScale > 0) {
      const strength = measure('beat strength', () => Math.min(1, energyNearBeat(s.energy, index) / onset.peakScale));
      events.push({ type: 'beat-strength', time: onset.at / frameRate, strength });
    }
  }

  function onHop(events) {
    s.frame += 1;
    s.energy.push(Math.sqrt(s.hopEnergy / config.hop));
    if (s.energy.length > maxHistory) s.energy.shift();
    s.hopEnergy = 0;
    analyseOnset();
    analyseChroma();
    measureAnnouncedBeat(events);
    if (s.frame % config.tempoEveryHops === 0) {
      updateTempo();
      const chromaKey = estimateKey(normalizeChroma(s.keyChroma)); // also null once the sound has faded out
      s.key = chromaKey && (s.chordKey ?? chromaKey);
      const chord = s.chord;
      const meter = s.beat ? estimateMeter(s.envelope, s.energy.slice(-s.envelope.length), s.beat) : null;
      events.push({ type: 'tick', time: s.frame / frameRate, bpm: s.beat?.bpm ?? null, chord, key: s.key, pulse: s.beat, meter });
    }
    if (s.beat && s.frame + lookaheadFrames >= s.beat.next) {
      const { bpm, period, next, peakScale } = s.beat;
      events.push({ type: 'beat', time: next / frameRate, bpm, chord: s.chord, key: s.key });
      s.lastEmitted = next;
      s.strengthQueue.push({ at: next, peakScale });
      s.beat = { ...s.beat, next: next + period };
    }
  }

  /** Adds a chunk of mono audio; returns the events it produced (often none). */
  function push(chunk) {
    const events = [];
    for (const frame of s.analysis.push(chunk)) {
      s.chordKey = frame.chordKey;
      s.chord = trackerChord(frame.chord, { prevChord: s.chord, key: s.key });
      events.push({ type: 'chord', time: frame.time, chord: s.chord, candidates: frame.candidates ?? null, key: s.key });
    }
    for (let i = 0; i < chunk.length; i += 1) {
      s.decimateSum += Number.isFinite(chunk[i]) ? chunk[i] : 0;
      s.decimateCount += 1;
      if (s.decimateCount < factor) continue;
      const mono = s.decimateSum / factor; // box average before decimating
      samples.push(mono);
      s.hopEnergy += mono * mono;
      s.decimateSum = 0;
      s.decimateCount = 0;
      s.sinceHop += 1;
      if (s.sinceHop === config.hop) {
        s.sinceHop = 0;
        onHop(events);
      }
    }
    return events;
  }

  function reset() {
    samples.clear();
    s = fresh();
  }

  const elapsed = () => (s.frame * config.hop + s.sinceHop + s.decimateCount / factor) / rate;
  return { push, reset, frameRate, elapsed };
}
