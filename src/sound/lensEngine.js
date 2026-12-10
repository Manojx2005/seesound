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
import {
  createAttackTracker, createMfccExtractor, distortionScore, octaveBandsDb,
  psychoacousticRoughness, psychoacousticSharpness, spectralFlatness, spectralRolloff,
} from './extractors/timbreExtra.js';
import { createMelodyTracker } from './extractors/melody.js';
import { createReverbTracker, stereoReadings } from './extractors/space.js';
import { createStructureTracker } from './extractors/structure.js';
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
      ...(event.type === 'tick' ? { 'rhythm.meter': reading(event.meter ?? null, event.meter?.confidence ?? 0) } : {}),
      ...(event.type === 'beat' ? { 'rhythm.beat': reading({ time: event.time }) } : {}),
    };
  }, before);
}

function pulseReadings({ bpm, pulse }) {
  const confidence = pulse?.strength ?? (bpm === null ? 0 : 1);
  const alternatives = pulse?.alternatives ?? [];
  const uncertain = Boolean(pulse && (pulse.clarity < .22
    || alternatives.some(({ score }) => pulse.score - score < .07)));
  return {
    'rhythm.tempo': reading(bpm === null ? null : { bpm, alternatives, uncertain }, confidence),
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
  const mfccExtractor = createMfccExtractor(sampleRate, FFT_SIZE);
  const attackTracker = createAttackTracker(sampleRate);
  const melodyTracker = createMelodyTracker(sampleRate);
  const reverbTracker = createReverbTracker(sampleRate);
  const structureTracker = createStructureTracker();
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
  let hasModelNotes = false;
  let spellingKey = null;
  let pitchHeight = reading(null);
  let harmony = null;
  let pendingHarmony = [];
  let latestStereo = null;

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

  function analyse(time, captureTime) {
    const publishSlow = hop % slowHops === 0;
    const hopAudio = window.subarray(FFT_SIZE - HOP_SIZE);
    const frame = measure('shared', () => buildAnalysisFrame(window, sampleRate, cache, tuning.raw ?? 0, true, measure));
    const levels = measure('loudness', () => meter.push(hopAudio));
    const period = measure('periodicity', () => periodicity(frame));
    const harm = measure('timbre.harmonicity', () => harmonicity(frame, period));
    pitchFrame(frame, time, publishSlow);
    if (publishSlow) pitchHeight = measure('pitch.height spectral', () => spectralPitchHeight(frame, tuning.raw ?? 0));
    const onset = measure('rhythm.onsetRate', () => {
      const spectrum = onsetSpectrum(frame.spectrum);
      onsets = onsetStep(spectrum, lastSpectrum, time, onsets);
      lastSpectrum = spectrum;
      return onsetRate(onsets.events, time);
    });
    const centroid = measure('timbre.spectralCentroid', () => spectralCentroid(frame));
    const bandsDb = measure('timbre.bands[7]', () => octaveBandsDb(frame, FFT_SIZE));
    const activeNotes = hasModelNotes && Number.isFinite(captureTime)
      ? noteEvents.filter(({ t0, t1 }) => t0 <= captureTime && (t1 === null || t1 >= captureTime - 100))
      : [];
    const melodic = measure('pitch.melody', () => melodyTracker.step({
      frame, period, harm, tuning: tuning.raw ?? 0, activeNotes, time, publishSlow,
    }));
    const attack = measure('timbre.attack', () => attackTracker.push(hopAudio));
    const astReverb = lastHeads?.effect ? Math.max(lastHeads.effect.Reverberation ?? 0, lastHeads.effect.Echo ?? 0) : null;
    const reverb = measure('space.reverb', () => reverbTracker.push(hopAudio, astReverb));
    const stereo = measure('space.stereo', () => stereoReadings(latestStereo));
    const structure = publishSlow ? measure('structure', () => structureTracker.step({
      time, chroma: frame.chroma, bandsDb, loudness: levels.momentary ?? frame.rms, onsetRate: onset, centroid,
    })) : null;
    return {
      'level.rms': reading(frame.rms),
      'level.loudnessMomentary': reading(levels.momentary),
      'level.loudnessShortTerm': reading(levels.shortTerm),
      'level.accent': reading(levels.accent),
      'level.dynamics': publishSlow ? reading(levels.dynamics) : (dsp['level.dynamics'] ?? reading(levels.dynamics)),
      'timbre.spectralCentroid': reading(centroid),
      'timbre.harmonicity': reading(harm),
      'timbre.richness': reading(measure('timbre.richness', () => richness(frame, period)), period?.r ?? 0),
      'timbre.percussiveLoudness': percussiveFrame(frame, publishSlow),
      'timbre.flatness': reading(measure('timbre.flatness', () => spectralFlatness(frame))),
      'timbre.rolloff': reading(measure('timbre.rolloff', () => spectralRolloff(frame))),
      'timbre.bands[7]': reading(bandsDb),
      'timbre.mfcc[13]': reading(measure('timbre.mfcc[13]', () => mfccExtractor(frame.spectrum, frame.power))),
      'timbre.attack': publishSlow ? reading(attack) : (dsp['timbre.attack'] ?? reading(attack)),
      'timbre.distortion': measure('timbre.distortion', () => distortionScore(frame, period, lastHeads?.effect?.Distortion)),
      'timbre.roughness': publishSlow
        ? reading(measure('timbre.roughness', () => harmony?.roughness ?? psychoacousticRoughness(frame)))
        : (dsp['timbre.roughness'] ?? reading(harmony?.roughness ?? null)),
      'timbre.sharpness': publishSlow
        ? reading(measure('timbre.sharpness', () => psychoacousticSharpness(frame)))
        : (dsp['timbre.sharpness'] ?? reading(null)),
      'rhythm.onsetRate': publishSlow ? reading(onset) : dsp['rhythm.onsetRate'],
      'tuning.offsetCents': tuning,
      'pitch.classes[12]': reading(frame.chroma, Math.max(...frame.chroma)),
      'pitch.melody': melodic.melody,
      'pitch.contour': melodic.contour,
      'pitch.vibrato': melodic.vibrato,
      'space.pan': stereo.pan,
      'space.width': stereo.width,
      'space.reverb': publishSlow ? reverb : (dsp['space.reverb'] ?? reverb),
      'structure.novelty': structure ? structure.novelty : (dsp['structure.novelty'] ?? reading(null)),
      'structure.energyTrend': structure ? structure.energyTrend : (dsp['structure.energyTrend'] ?? reading(null)),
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
  function push(chunk, { events = [], captureTime, stereo = null, collect = true } = {}) {
    latestStereo = stereo;
    tracker = measure('tracker merge', () => trackerValues(tracker, events));
    const simultaneousNotes = hasModelNotes && Number.isFinite(captureTime)
      ? noteEvents.filter(({ t0, t1 }) => t0 <= captureTime && (t1 === null || t1 > captureTime - 250))
      : [];
    pendingHarmony.push(...measure('harmony analysis', () => harmonyAnalysis.push(chunk, tuning.raw ?? 0, simultaneousNotes)));
    const frames = [];
    let next = 0;
    for (let i = 0; i < chunk.length; i += 1) {
      window[fill++] = sanitizeSample(chunk[i]);
      if (fill !== FFT_SIZE) continue;
      hop += 1;
      const sampleTime = captureTime === undefined ? undefined : captureTime - (chunk.length - i - 1) * 1000 / sampleRate;
      dsp = analyse(hop * HOP_SIZE / sampleRate, sampleTime);
      while (pendingHarmony[next]?.time <= hop * HOP_SIZE / sampleRate) harmony = pendingHarmony[next++];
      window.copyWithin(0, HOP_SIZE);
      fill = FFT_SIZE - HOP_SIZE;
      if (collect) frames.push(frame(sampleTime));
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
      'style.detail': reading(result?.detail ?? null, result?.detail?.score ?? 0),
    }));
  }

  function noteContext() {
    return { key: harmony ? harmony.key : tracker['harmony.key']?.raw ?? null, tuning: tuning.raw ?? 0 };
  }

  function receiveNotes(events, key = noteContext().key, source = null) {
    noteEvents = [...events];
    spellingKey = key;
    hasModelNotes = source === 'basic-pitch';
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
