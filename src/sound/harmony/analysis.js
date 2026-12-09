import { createRingBuffer } from '../../audio/ringBuffer.js';
import { sanitizeSample } from '../frame.js';
import { chordCandidates, smoothChord } from './chord.js';
import { chordTension, harmonyChangeRate, intervalReadings, spectralConsonance } from './features.js';
import { DEFAULT_KEY_PROFILE, tonalKey } from './key.js';
import { bassEstimate, harmonicPeaks, pitchEvidence, SIZE } from './spectrum.js';

const plain = (_, fn) => fn();

export function createHarmonyAnalysis(sampleRate, { keyProfile = DEFAULT_KEY_PROFILE, measure = plain } = {}) {
  const factor = Math.max(1, Math.round(sampleRate / 12000));
  const rate = sampleRate / factor;
  const hop = Math.round(rate / 10);
  const ring = createRingBuffer(SIZE);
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

  function analyse(time, tuning) {
    const peaks = measure('harmony spectrum', () => harmonicPeaks(ring.latest(), rate));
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
      windowScores = [...windowScores.slice(-9), chordCandidates(evidence.chroma, bass, tonality.key)];
      const result = smoothChord(windowScores);
      return result?.isClear ? result : null;
    });
    const changeRate = measure('harmony.changeRate', () => countChange(chord, time));
    return {
      time, chord, bass, changeRate, ...tonality, keyChroma: accumulated,
      intervals: measure('harmony.intervals', () => intervalReadings(evidence.notes)),
      consonance: measure('harmony.consonance', () => spectralConsonance(peaks)),
      tension: measure('harmony.tension', () => chordTension(chord, tonality.key)),
    };
  }

  // Decimate once and analyse a longer window at 10 Hz for bass resolution.
  function push(chunk, tuning = 0) {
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
      if (ring.size === SIZE && cursor % hop === 0) observations.push(analyse(cursor / rate, tuning));
    }
    return observations;
  }

  return { push };
}
