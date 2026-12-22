import { createRingBuffer } from '../../audio/ringBuffer.js';
import { createChordKeyTracker } from '../../harmony/chordKey.js';
import { sanitizeSample } from '../frame.js';
import { CHORD_FAMILY, chordCandidates, smoothChord } from './chord.js';
import { chordTension, harmonyChangeRate, intervalReadings, spectralConsonance } from './features.js';
import { psychoacousticRoughness } from '../extractors/timbreExtra.js';
import { DEFAULT_KEY_PROFILE, tonalKey } from './key.js';
import { DEFAULT_CHORD_MODEL } from './prior.js';
import { ACTIVE_SIZE, bassEstimate, harmonicPeaks, MIN_SIZE, pitchEvidence, semitoneSpectrum, SIZE, windowSpectrum } from './spectrum.js';
import { createChordModel, MODEL_MIX, modelObservation } from './chordModel.js';
import CHORD_MODEL from './chordModel.json' with { type: 'json' };

const plain = (_, fn) => fn();
// Late-reverb estimate: a slow average of recent chroma, partly subtracted so the previous chord's tail does not
// outvote the notes just played. Tuned on the harmony evaluation (RT60 1.5 s maj/min 0.777 → 0.790, clean unchanged).
const REVERB_SUBTRACT = .25;
const REVERB_DECAY = .85; // per 100 ms analysis step
const BASS_ANCHOR_MIDI = 54; // below F#3 (~185 Hz) = true bass register; above = upper arpeggio strings
const CHORD_INTERVALS = new Set([0, 3, 4, 7]);

const HELD_BASS_DECAY = .965; // per 100 ms step: a bass struck once a bar still anchors the end of a ~1.3 s bar
const HELD_BASS_MIN = .42;

const fadeBass = (held) => ({ ...held, confidence: held.confidence * HELD_BASS_DECAY });

/**
 * The bass note to anchor the chord on. A new note in the bass register replaces it, unless it is a higher chord
 * tone of the held note (the 5th or 3rd picked after the root in an arpeggio), which keeps the root. Notes above
 * the bass register (upper strings, the melody) never clear it; it fades out over about a bar.
 */
export function updateHeldBass(heldBass, bass, hasPeaks) {
  if (!hasPeaks) return null;
  const isLive = heldBass && heldBass.confidence >= HELD_BASS_MIN;
  if (bass && bass.midi < BASS_ANCHOR_MIDI && bass.confidence >= .5) {
    const isHigherChordTone = isLive && bass.midi > heldBass.midi + .5
      && CHORD_INTERVALS.has((bass.pc - heldBass.pc + 12) % 12);
    return isHigherChordTone ? fadeBass(heldBass) : bass;
  }
  return isLive ? fadeBass(heldBass) : null;
}

/** The chord as the major or minor triad the key finder counts; sus, power and diminished chords say nothing here. */
function keyTriad(chord) {
  const quality = CHORD_FAMILY[chord?.quality];
  return quality === 'major' || quality === 'minor' ? { root: chord.root, quality } : null;
}

export function supportedChroma(chroma, notes) {
  if (!notes.length) return chroma;
  const floor = .24 * Math.max(...chroma);
  const confirmed = new Set(notes.filter(({ conf, pitchClass }) => conf >= .75 && chroma[pitchClass] >= floor)
    .map(({ pitchClass }) => pitchClass));
  return chroma.map((value, pc) => confirmed.has(pc) ? value * 1.12 : value);
}

export function createHarmonyAnalysis(sampleRate, { keyProfile = DEFAULT_KEY_PROFILE, measure = plain, chordModel = DEFAULT_CHORD_MODEL, learned = CHORD_MODEL, mix = MODEL_MIX } = {}) {
  // The trained chord model (chordModel.js, scripts/chord-model); learned: null scores chords with the rules alone.
  const model = learned ? createChordModel(learned) : null;
  const factor = Math.max(1, Math.round(sampleRate / 12000));
  const rate = sampleRate / factor;
  const hop = Math.round(rate / 10);
  const ring = createRingBuffer(SIZE);
  let chordChroma = new Array(12).fill(0);
  let lingering = new Array(12).fill(0);
  let windowScores = [];
  let accumulated = new Array(12).fill(0);
  let key = { key: null, clarity: null, mode: null };
  let steps = 0;
  let silence = 0;
  let cursor = 0;
  let remaining = 0;
  let decimate = 0;
  let chordChanges = [];
  let lastChord = null;
  let pendingChord = null;
  let heldBass = null;
  const chordKeys = createChordKeyTracker();

  function countChange(chord, time) {
    const id = chord ? chord.root + ':' + chord.quality : null;
    if (id === null) {
      pendingChord = null;
      if (silence >= 3) lastChord = null;
    } else if (id === lastChord) {
      pendingChord = null;
    } else {
      pendingChord = pendingChord?.id === id ? { ...pendingChord, count: pendingChord.count + 1 } : { id, count: 1, time };
      if (pendingChord.count >= 3) {
        if (lastChord) chordChanges.push(pendingChord.time);
        lastChord = id;
        pendingChord = null;
      }
    }
    chordChanges = chordChanges.filter((event) => event > time - 8);
    return harmonyChangeRate(chordChanges, time);
  }

  function analyse(time, tuning, notes) {
    const audio = ring.latest(Math.min(ring.size, ACTIVE_SIZE));
    const spectrum = measure('harmony spectrum', () => windowSpectrum(audio));
    const peaks = measure('harmony peaks', () => harmonicPeaks(audio, rate, spectrum));
    const pitchSpectrum = semitoneSpectrum(spectrum, rate, tuning);
    const evidence = measure('harmony chroma', () => pitchEvidence(peaks, tuning));
    const bass = measure('pitch.bass', () => bassEstimate(evidence));
    silence = peaks.length ? 0 : silence + 1;
    steps += 1;
    const tonality = measure('harmony.key', () => {
      accumulated = accumulated.map((value, pc) => value * .985 + evidence.chroma[pc]);
      const threshold = .13 * Math.max(...accumulated);
      const enoughClasses = accumulated.filter((value) => value > threshold).length >= 4;
      if (steps % 5 === 0) key = enoughClasses ? tonalKey(accumulated, keyProfile) : { key: null, clarity: null, mode: null };
      return silence >= 5 ? { key: null, clarity: null, mode: null } : key;
    });
    const chord = measure('harmony.chord', () => {
      const raw = supportedChroma(evidence.chroma, notes);
      const observed = raw.map((value, pc) => Math.max(0, value - REVERB_SUBTRACT * lingering[pc]));
      lingering = raw.map((value, pc) => REVERB_DECAY * lingering[pc] + (1 - REVERB_DECAY) * value);
      // Collect fingerpicked arpeggio notes across ~300–400 ms without holding a chord through silence.
      chordChroma = peaks.length ? observed.map((value, pc) => .58 * value + .42 * chordChroma[pc]) : observed;
      heldBass = updateHeldBass(heldBass, bass, peaks.length > 0);
      // A bass that is still sounding is scored as usual; one remembered after it faded anchors harder (chord.js).
      const isRemembered = !(bass && bass.midi < BASS_ANCHOR_MIDI) && heldBass?.confidence >= HELD_BASS_MIN;
      const chordBass = isRemembered ? { ...heldBass, isHeld: true } : bass;
      const rules = chordCandidates(chordChroma, chordBass, tonality.key, bass, chordModel);
      const observation = model ? modelObservation(model.push(pitchSpectrum), rules, mix) : rules;
      windowScores = [...windowScores.slice(-6), observation];
      const result = smoothChord(windowScores, chordModel);
      return result?.isClear ? result : null;
    });
    // Once a few chords are known they name the key better than the pitch energy does (chordKey.js).
    const chordKey = chordKeys.push(keyTriad(chord), time, silence > 0);
    const shownKey = silence >= 5 ? null : chordKey ?? tonality.key;
    const changeRate = measure('harmony.changeRate', () => countChange(chord, time));
    return {
      time, chord, bass, changeRate, ...tonality, key: shownKey, chordKey, keyChroma: accumulated,
      candidates: windowScores.at(-1) ?? null, // this frame's chord scores, for whole-file smoothing (chordPath)
      pitchSpectrum, // the chord model's input (semitoneSpectrum)
      intervals: measure('harmony.intervals', () => intervalReadings(evidence.notes)),
      consonance: measure('harmony.consonance', () => spectralConsonance(peaks)),
      roughness: peaks.length ? psychoacousticRoughness({ peaks, power: 1 }) : null,
      tension: measure('harmony.tension', () => chordTension(chord, shownKey)),
    };
  }

  // Decimate once and analyse a longer window at 10 Hz for bass resolution.
  function push(chunk, tuning = 0, notes = []) {
    const reduced = new Float32Array(Math.floor((chunk.length + remaining) / factor));
    let written = 0;
    for (const value of chunk) {
      decimate += sanitizeSample(value);
      remaining += 1;
      if (remaining !== factor) continue;
      reduced[written++] = decimate / factor;
      decimate = remaining = 0;
    }
    const observations = [];
    for (let offset = 0; offset < reduced.length;) {
      const count = Math.min(reduced.length - offset, hop - cursor % hop);
      ring.push(reduced.subarray(offset, offset + count));
      offset += count;
      cursor += count;
      if (ring.size >= MIN_SIZE && cursor % hop === 0) observations.push(analyse(cursor / rate, tuning, notes));
    }
    return observations;
  }

  return { push };
}
