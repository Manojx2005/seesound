// Which chord was strummed: one answer for every strum. Strings ring on for seconds, so what merely sounds proves nothing; this
// waits for the strings to be struck, then lets the trained chord model hear that strum alone.
import { createRingBuffer } from '../audio/ringBuffer.js';
import { createChordModel, MODEL_FAMILIES, MODEL_NO_CHORD } from '../sound/harmony/chordModel.js';
import CHORD_MODEL from '../sound/harmony/chordModel.json' with { type: 'json' };
import { ownNotes } from './noteCheck.js';
import { ACTIVE_SIZE, harmonicPeaks, SIZE, semitoneSpectrum, windowSpectrum } from '../sound/harmony/spectrum.js';

const MODEL_RATE = 12000;
const HOP_SECONDS = 0.02;
const TONE_SIZE = 1200; // samples of the window that looks for a strike: 0.1 s
const TONE_LOW = 45; // the notes a strike is looked for in
const TONE_HIGH = 88;
const BACK_HOPS = 4; // a strike is a change within this many hops
// Both are set on generated strums, clean and through a cheap phone: a phone that turns itself up in a pause makes the tone
// grow as well, but only a pick brightens the sound all at once.
const STRUCK = 0.17; // this share of the tone is new
const BRIGHTER = 2.6; // and the highs are this many times as strong
// A hammer brightens the sound far less than a pick; what is new in the tone tells its strikes instead.
const PIANO = Object.freeze({ struck: 0.25, brighter: 1.4 });
const GUITAR = Object.freeze({ struck: STRUCK, brighter: BRIGHTER });
const STILL_THERE = 0.1; // and this much still is at the first listening: a scrape or a knock is gone by then
const LOUDEST_FALL = 0.9985;
const QUIET = 0.04; // of the loudest lately: the room, not a strum
const MIN_TONE = 0.02; // the same for silence
const NEAR = 0.45; // semitones
const ADDED = 1.3; // a peak this much stronger than before was struck, not left ringing
const TOP_STRING = 80; // above it come overtones and the hiss of the strings
const LEAST_HIGHS = 1e-5; // silence
const REST_SECONDS = 0.18; // a pick takes a while to cross the strings
const BEFORE_SECONDS = 0.14; // when a strike is noticed, the sound this long ago is from before it
const LISTEN_AT = [0.26, 0.33, 0.4]; // after the strike: the model's window (0.22 s) holds this strum only

const toneBands = (rate) => Array.from({ length: TONE_HIGH - TONE_LOW }, (_, i) => [-0.5, 0.5].map((side) => 440 * 2 ** ((TONE_LOW + i + side - 69) / 12) * SIZE / rate));
const sumOf = (values) => values.reduce((sum, value) => sum + value, 0);

/** How much of a tone is new since an earlier one, 0 to 1. Noise fills every note alike, so what all of them have does not count. */
function newShare(tone, earlier) {
  const total = sumOf(tone);
  if (!(total > 0)) return 0;
  const noise = tone.toSorted((x, y) => x - y)[tone.length >> 1];
  const added = tone.reduce((sum, value, i) => sum + Math.max(0, value - Math.max(noise, earlier[i])), 0);
  return added / total;
}

/** The model's 36 chords and "no chord" as { chord, share }, the likeliest first. */
const ranked = (logs) => {
  const top = Math.max(...logs);
  const shares = logs.map((value) => Math.exp(value - top));
  const total = shares.reduce((sum, value) => sum + value, 0);
  return shares.map((share, i) => ({ chord: i === MODEL_NO_CHORD ? null : { root: Math.floor(i / 3), quality: MODEL_FAMILIES[i % 3] }, share: share / total }))
    .sort((a, b) => b.share - a.share);
};

/** The strings that were struck: the peaks that were not there before, without their overtones. */
function struckNotes(peaks, earlier) {
  const wasThere = (hz) => earlier.reduce((most, peak) => (Math.abs(12 * Math.log2(peak.hz / hz)) < NEAR ? Math.max(most, peak.amplitude) : most), 0);
  const added = peaks.filter(({ hz, amplitude }) => amplitude > ADDED * wasThere(hz));
  const top = added.reduce((most, { amplitude }) => Math.max(most, amplitude), 0);
  return ownNotes(added.map(({ hz, amplitude }) => ({ pitch: 69 + 12 * Math.log2(hz / 440), level: amplitude / top, amplitude }))).filter(({ pitch }) => pitch < TOP_STRING);
}

/** push(chunk) returns every strike as it is noticed, { struckAt, time, chords: null }, and the strums as they become known: { struckAt, time, chords: ranked, notes: struck, low to high }. isPiano: keys, not strings. isUkulele: no low strings. */
export function createStrumReader(sampleRate, { isPiano = false, isUkulele = false } = {}) {
  const { struck, brighter } = isPiano ? PIANO : GUITAR;
  const factor = Math.max(1, Math.round(sampleRate / MODEL_RATE));
  const rate = sampleRate / factor;
  const hop = Math.round(rate * HOP_SECONDS);
  const ring = createRingBuffer(ACTIVE_SIZE + Math.round(rate * BEFORE_SECONDS));
  const heard = new Float32Array(hop); // the hop being filled
  const model = createChordModel(CHORD_MODEL);
  const bands = toneBands(rate);
  let sum = 0;
  let taken = 0;
  let count = 0;
  let tones = [];
  let highs = [];
  let loudest = MIN_TONE;
  let strike = null; // { at, before, peaks, notes, logs, next }
  let lastAt = -Infinity;

  function readTone() {
    const spectrum = windowSpectrum(ring.latest(TONE_SIZE));
    return bands.map(([low, high]) => {
      let most = 0;
      for (let k = Math.ceil(low); k <= high; k += 1) most = Math.max(most, spectrum[k]);
      return most;
    });
  }

  /** The strength of the highs in the last hop: how much the sound changes from sample to sample. */
  function readHighs() {
    const samples = ring.latest(hop + 1);
    let power = 0;
    for (let i = 1; i < samples.length; i += 1) power += (samples[i] - samples[i - 1]) ** 2;
    return Math.sqrt(power / hop) + LEAST_HIGHS;
  }

  function listen(time, tone) {
    const { at } = strike;
    if (strike.next === 0 && newShare(tone, strike.before) < STILL_THERE) { strike = null; return null; }
    const audio = ring.latest(ACTIVE_SIZE);
    const spectrum = windowSpectrum(audio);
    const notes = strike.next === 0 ? struckNotes(harmonicPeaks(audio, rate, spectrum), strike.peaks) : strike.notes;
    const probs = model.push(semitoneSpectrum(spectrum, rate));
    const logs = strike.logs.map((value, i) => value + Math.log(Math.max(1e-6, probs[i])) / LISTEN_AT.length);
    strike = { ...strike, notes, logs, next: strike.next + 1 };
    if (strike.next < LISTEN_AT.length) return null;
    strike = null;
    return { struckAt: at, time, chords: ranked(logs), notes, ...(isPiano ? { isPiano } : {}), ...(isUkulele ? { isUkulele } : {}) };
  }

  function step() {
    const time = count / rate;
    const tone = readTone();
    const loudness = sumOf(tone);
    loudest = Math.max(MIN_TONE, loudest * LOUDEST_FALL, loudness);
    const before = tones[0] ?? tone.map(() => 0);
    tones = [...tones, tone].slice(-BACK_HOPS);
    const share = newShare(tone, before);
    const high = readHighs();
    highs = [...highs, high].slice(-BACK_HOPS * 2);
    const isBright = highs.some((value, i) => i >= BACK_HOPS && value > highs[i - BACK_HOPS] * brighter) || highs.length < BACK_HOPS * 2;
    if (time - lastAt > REST_SECONDS && share > struck && isBright && loudness > loudest * QUIET) {
      lastAt = time;
      const past = ring.latest(ring.size).subarray(0, ACTIVE_SIZE);
      const earlier = harmonicPeaks(past, rate);
      strike = { at: time, before, peaks: earlier, logs: new Array(MODEL_NO_CHORD + 1).fill(0), next: 0 };
      model.reset();
      return { struckAt: time, time, chords: null };
    }
    return strike && time - strike.at >= LISTEN_AT[strike.next] ? listen(time, tone) : null;
  }

  return {
    push(chunk) {
      const found = [];
      for (const value of chunk) {
        sum += value;
        taken += 1;
        if (taken < factor) continue;
        heard[count % hop] = sum / factor;
        sum = 0;
        taken = 0;
        count += 1;
        if (count % hop) continue;
        ring.push(heard);
        const strum = ring.size >= TONE_SIZE ? step() : null;
        if (strum) found.push(strum);
      }
      return found;
    },
  };
}
