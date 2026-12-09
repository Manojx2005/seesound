import { createFrameCache, buildAnalysisFrame, FFT_SIZE, HOP_SIZE, sanitizeSample } from './frame.js';
import { toLensFrame } from './lensFrame.js';
import { hpssConfig, percussiveLoudness } from './dsp/hpss.js';
import { createLevelMeter } from './extractors/level.js';
import { onsetRate, onsetSpectrum, onsetStep } from './extractors/rhythm.js';
import { semanticValues } from './extractors/semantic.js';
import { affectEstimate, fittedAffect, prepareAffectHead, SILENCE_DB } from './extractors/affect.js';
import { loadDescriptorVectors, scoreDescriptors } from './extractors/descriptors.js';
import descriptorEmbeddings from './extractors/descriptorEmbeddings.json' with { type: 'json' };
import { harmonicity, periodicity, richness, spectralCentroid } from './extractors/timbre.js';
import { tuningEstimate, tuningObservation } from './extractors/tuning.js';
import { noteReadings, spectralPitchHeight } from './notes/noteValues.js';
import { createHarmonyAnalysis } from './harmony/analysis.js';
import { intervalReadings } from './harmony/features.js';

const reading = (raw, conf = raw === null ? 0 : 1) => ({ raw, conf });
const DEFAULT_DESCRIPTORS = loadDescriptorVectors(descriptorEmbeddings);

export function trackerValues(before, events) {
  return events.reduce((values, event) => {
    if (event.type === 'beat-strength') return { ...values, 'rhythm.beatStrength': reading(event.strength) };
    if (event.type !== 'tick' && event.type !== 'beat') return values;
    const chord = event.chord?.isClear ? event.chord : null;
    return {
      ...values,
      'harmony.chord': reading(chord, chord?.score ?? 0),
      'harmony.key': reading(event.key, event.key?.confidence ?? 0),
      ...(event.type === 'tick' ? pulseReadings(event) : {}),
      ...(event.type === 'beat' ? { 'rhythm.beat': reading({ time: event.time }) } : {}),
    };
  }, before);
}

function pulseReadings({ bpm, pulse }) {
  const confidence = pulse?.strength ?? (bpm === null ? 0 : 1);
  return {
    'rhythm.tempo': reading(bpm === null ? null : { bpm, alternatives: pulse?.alternatives ?? [] }, confidence),
    'rhythm.pulseClarity': reading(pulse?.clarity ?? null, confidence),
    'rhythm.syncopation': reading(pulse?.syncopation ?? null, confidence),
    ...(bpm === null ? { 'rhythm.beatStrength': reading(null) } : {}),
  };
}

export function createLensEngine({ sampleRate, profile = null, affectHead = null, descriptorVectors = DEFAULT_DESCRIPTORS }) {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000) throw new RangeError('Invalid lens sample rate');
  const preparedHead = affectHead ? prepareAffectHead(affectHead) : null;
  const cache = createFrameCache(sampleRate);
  const meter = createLevelMeter(sampleRate);
  const hpss = hpssConfig(sampleRate, FFT_SIZE, HOP_SIZE);
  const slowHops = Math.max(1, Math.round(0.5 * sampleRate / HOP_SIZE));
  // 0.5 s publishes, with HPSS computed at hop resolution so transients cannot fall between snapshots.
  const spectrumCount = 2 * hpss.timeRadius + 1;
  let window = new Float32Array(FFT_SIZE);
  let fill = FFT_SIZE - HOP_SIZE;
  let hop = 0;
  let dsp = {};
  let tracker = {};
  let model = {};
  let lastModel = null;
  let lastHeads = null;
  let fitted = null;
  let lastSpectrum = null;
  let onsets = { flux: [], events: [] };
  let history = [];
  let tuningHistory = [];
  let tuning = reading(null);
  let lastTuning = -Infinity;
  let peakPercussion = -Infinity;
  let noteEvents = [];
  let spellingKey = null;
  let pitchHeight = reading(null);
  let harmony = null;
  let pendingHarmony = [];

  const measure = profile ? (id, task) => {
    const started = performance.now();
    const result = task();
    profile(id, (performance.now() - started) * 1000);
    return result;
  } : (_, task) => task();
  const harmonyAnalysis = createHarmonyAnalysis(sampleRate, { measure });

  function pitchFrame(frame, time, publishSlow) {
    measure('tuning.offsetCents', () => {
      const observation = time - lastTuning >= 0.075 ? tuningObservation(frame) : null;
      tuningHistory = tuningHistory.filter(({ t }) => t > time - 24);
      if (observation) {
        tuningHistory.push({ t: time, observation });
        lastTuning = time;
      }
      if (publishSlow) tuning = tuningEstimate(tuningHistory.map((point) => point.observation), tuning.raw);
    });
  }

  function percussiveFrame(frame, publishSlow) {
    history = [...history.slice(1 - spectrumCount), frame.spectrum];
    const relative = measure('timbre.percussiveLoudness', () => percussiveLoudness(history, hpss));
    if (relative !== null) peakPercussion = Math.max(peakPercussion, relative);
    if (publishSlow) {
      const result = Number.isFinite(peakPercussion) ? peakPercussion : null;
      peakPercussion = -Infinity;
      return reading(result);
    }
    return dsp['timbre.percussiveLoudness'];
  }

  function analyse(time) {
    const publishSlow = hop % slowHops === 0;
    const frame = measure('shared', () => buildAnalysisFrame(window, sampleRate, cache, tuning.raw ?? 0, true, measure));
    const levels = measure('loudness', () => meter.push(window.subarray(FFT_SIZE - HOP_SIZE)));
    const period = measure('periodicity', () => periodicity(frame));
    pitchFrame(frame, time, publishSlow);
    if (publishSlow) pitchHeight = measure('pitch.height spectral', () => spectralPitchHeight(frame, tuning.raw ?? 0));
    const onset = measure('rhythm.onsetRate', () => {
      const spectrum = onsetSpectrum(frame.spectrum);
      onsets = onsetStep(spectrum, lastSpectrum, time, onsets);
      lastSpectrum = spectrum;
      return onsetRate(onsets.events, time);
    });
    return {
      'level.rms': reading(frame.rms),
      'level.loudnessMomentary': reading(levels.momentary),
      'level.loudnessShortTerm': reading(levels.shortTerm),
      'level.accent': reading(levels.accent),
      'timbre.spectralCentroid': reading(measure('timbre.spectralCentroid', () => spectralCentroid(frame))),
      'timbre.harmonicity': reading(measure('timbre.harmonicity', () => harmonicity(frame, period))),
      'timbre.richness': reading(measure('timbre.richness', () => richness(frame, period)), period?.r ?? 0),
      'timbre.percussiveLoudness': percussiveFrame(frame, publishSlow),
      'rhythm.onsetRate': publishSlow ? reading(onset) : dsp['rhythm.onsetRate'],
      'tuning.offsetCents': tuning,
      'pitch.classes[12]': reading(frame.chroma, Math.max(...frame.chroma)),
    };
  }

  function frame(t = hop * HOP_SIZE / sampleRate * 1000) {
    const notes = noteEvents.filter(({ t0, t1 }) => t0 <= t && (t1 === null || t1 >= t - 1000));
    const activeLevel = dsp['level.loudnessMomentary']?.raw ?? dsp['level.rms']?.raw ?? null;
    const isSilent = hop > 0 && (activeLevel === null || activeLevel < SILENCE_DB);
    const affect = isSilent
      ? { valence: { raw: null, conf: 0 }, arousal: { raw: null, conf: 0 } }
      : (fitted ?? measure('affect estimate', () => affectEstimate({
        heads: lastHeads,
        level: activeLevel,
        onsetRate: dsp['rhythm.onsetRate']?.raw ?? null,
        mode: harmony?.mode ?? null,
        tempo: tracker['rhythm.tempo']?.raw?.bpm ?? null,
      })));
    const values = {
      ...dsp,
      ...tracker,
      ...model,
      ...noteReadings(notes, spellingKey, pitchHeight),
      'affect.valence': affect.valence,
      'affect.arousal': affect.arousal,
    };
    if (harmony) Object.assign(values, harmonicReadings(harmony, notes));
    return toLensFrame(t, values, notes);
  }

  // Private streaming buffers only. Capture data and published frames are never mutated.
  function push(chunk, { events = [], captureTime, collect = true } = {}) {
    tracker = measure('tracker merge', () => trackerValues(tracker, events));
    pendingHarmony.push(...measure('harmony analysis', () => harmonyAnalysis.push(chunk, tuning.raw ?? 0)));
    const frames = [];
    let next = 0;
    for (let i = 0; i < chunk.length; i += 1) {
      window[fill++] = sanitizeSample(chunk[i]);
      if (fill !== FFT_SIZE) continue;
      hop += 1;
      dsp = analyse(hop * HOP_SIZE / sampleRate);
      while (pendingHarmony[next]?.time <= hop * HOP_SIZE / sampleRate) harmony = pendingHarmony[next++];
      window.copyWithin(0, HOP_SIZE);
      fill = FFT_SIZE - HOP_SIZE;
      if (collect) frames.push(frame(captureTime === undefined ? undefined : captureTime - (chunk.length - i - 1) * 1000 / sampleRate));
    }
    pendingHarmony = pendingHarmony.slice(next);
    return frames;
  }

  function receiveModel(result) {
    if (result === lastModel) return;
    lastModel = result;
    lastHeads = result?.heads ?? null;
    const descriptors = measure('descriptor mapping', () => scoreDescriptors(result?.embedding, descriptorVectors));
    fitted = preparedHead && result?.embedding ? measure('affect head', () => fittedAffect(result.embedding, preparedHead)) : null;
    model = measure('ast mapping', () => ({
      ...semanticValues(result?.heads),
      ...descriptors,
      'style.genre': reading(result?.genre ?? null, result?.genre?.scores[result.genre.top] ?? 0),
    }));
  }

  function noteContext() {
    return { key: harmony ? harmony.key : tracker['harmony.key']?.raw ?? null, tuning: tuning.raw ?? 0 };
  }

  function receiveNotes(events, key = noteContext().key) {
    noteEvents = [...events];
    spellingKey = key;
  }

  return { push, receiveModel, receiveNotes, noteContext, frame };
}

function harmonicReadings(harmony, notes) {
  const { chord, key, bass, clarity, mode, intervals, consonance, tension, changeRate } = harmony;
  const active = notes.filter(({ t1 }) => t1 === null);
  const fromNotes = intervalReadings(active);
  return {
    'harmony.chord': reading(chord, chord?.score ?? 0),
    'harmony.key': reading(key, key?.confidence ?? 0),
    'harmony.keyClarity': reading(clarity, key?.score ?? 0),
    'harmony.mode': reading(mode, clarity ?? 0),
    'harmony.intervals': reading(fromNotes ?? intervals, fromNotes ? Math.min(...active.map(({ conf }) => conf)) : intervals ? .45 : 0),
    'harmony.consonance': reading(consonance),
    'harmony.tension': reading(tension, tension === null ? 0 : Math.min(chord.score, clarity)),
    'harmony.changeRate': reading(changeRate),
    'pitch.bass': reading(bass?.midi ?? null, bass?.confidence ?? 0),
  };
}
