// What a check of single notes and chords needs from the sound: its spectral peaks about 23 times a second, and attacks.
import { fftRotations, hannWindow, magnitudeSpectrum } from '../audio/fft.js';
import { clearLow } from './lowNote.js';
import { createStrumReader } from './strumReader.js';
import { createRingBuffer } from '../audio/ringBuffer.js';

const WINDOW_SECONDS = 0.17; // long enough to tell low neighbours apart, short enough to answer at once
const LOWEST_HZ = 50;
const HIGHEST_HZ = 5000;
const PEAK_FLOOR = 0.03; // of the strongest peak: above the window's own side lobes
const NOISE_FACTOR = 5; // a peak stands this far above the median of the spectrum
const MIN_RMS = 0.0004; // about -68 dBFS, as for the other note readers
const ATTACK_SIZE = 1024;
const ATTACK_HISTORY = 24;
const ATTACK_RATIO = 2.2;
const ATTACK_FLOOR = 0.13; // set on generated notes: attacks through a cheap phone reach 0.16 to 0.5, everything else 0.11
const ATTACK_TOP_HZ = 4700;
const FULL_LEVEL = 30; // the strongest bin counts as this much, however quiet the microphone
const LEVEL_FALL = 0.998; // per attack frame: the loudness it is compared with fades over some seconds

const THUMPS = Object.freeze([[42, 48], [53.5, 58.5]]); // where a guitar's body sounds by itself, as MIDI numbers
const THUMP_OVERTONE = 0.06; // of the peak's own strength
const THUMP_STEPS = [2, 3].map((harmonic) => 12 * Math.log2(harmonic));

const powerOfTwo = (n) => 2 ** Math.round(Math.log2(n));

function findPeaks(spectrum, binHz) {
  const first = Math.max(2, Math.ceil(LOWEST_HZ / binHz));
  const last = Math.min(spectrum.length - 2, Math.floor(HIGHEST_HZ / binHz));
  const range = spectrum.slice(first, last + 1).sort();
  const max = range.at(-1);
  const floor = Math.max(max * PEAK_FLOOR, range[range.length >> 1] * NOISE_FACTOR);
  const peaks = [];
  for (let i = first; i <= last; i += 1) {
    const value = spectrum[i];
    if (value < floor || value <= spectrum[i - 1] || value < spectrum[i + 1]) continue;
    const a = Math.log(spectrum[i - 1] + 1e-12);
    const b = Math.log(value + 1e-12);
    const c = Math.log(spectrum[i + 1] + 1e-12);
    const shift = (a - c) / (2 * (a - 2 * b + c) || -1);
    peaks.push({ pitch: 69 + 12 * Math.log2((i + shift) * binHz / 440), level: value / max, amplitude: value });
  }
  return peaks;
}

/**
 * A guitar's wooden body thumps when a string is struck or damped, at about 100 and 200 Hz: that looks like an A or a G that
 * nobody played. A string has overtones, a thump has none.
 */
function withoutThumps(peaks) {
  const hasOvertone = (low) => peaks.some(({ pitch, amplitude }) => amplitude >= THUMP_OVERTONE * low.amplitude && THUMP_STEPS.some((step) => Math.abs(pitch - low.pitch - step) < 0.4));
  const strings = peaks.filter((peak) => !THUMPS.some(([from, to]) => peak.pitch >= from && peak.pitch <= to) || hasOvertone(peak));
  if (strings.length === peaks.length) return peaks;
  const top = strings.reduce((max, { amplitude }) => Math.max(max, amplitude), 0);
  return strings.map((peak) => ({ ...peak, level: peak.amplitude / top }));
}

/**
 * push(chunk) returns the frames that became ready: { time, peaks, attackAt }. time is in seconds of sound heard;
 * peaks: { pitch (a MIDI number with its fraction), level (1 = the strongest), amplitude }; attackAt: the last attack's time;
 * strum: on the frame where a strum became known, what strumReader.js says of it; struckAt: when the last one began. options: for strumReader.js, and isLine: one note at a time is played, so a low one is found by its whole row of overtones.
 */
export function createPitchFrames(sampleRate, options = {}) {
  const strumReader = createStrumReader(sampleRate, options);
  let strums = [];
  let struckAt = -Infinity;
  const size = powerOfTwo(sampleRate * WINDOW_SECONDS);
  const hop = size / 4;
  const ring = createRingBuffer(size + ATTACK_SIZE);
  const window = hannWindow(size);
  const rotations = fftRotations(size);
  const shortWindow = hannWindow(ATTACK_SIZE);
  const shortRotations = fftRotations(ATTACK_SIZE);
  let heard = 0;
  let previous = null;
  let fluxes = [];
  let attackAt = -Infinity;
  let loudest = 0;
  const attackBins = Math.ceil(ATTACK_TOP_HZ * ATTACK_SIZE / sampleRate);

  function readAttack() {
    const frame = ring.latest(ATTACK_SIZE);
    const magnitudes = magnitudeSpectrum(frame, shortWindow, shortRotations).subarray(2, attackBins);
    loudest = Math.max(loudest * LEVEL_FALL, MIN_RMS * ATTACK_SIZE / 4, magnitudes.reduce((max, value) => Math.max(max, value), 0));
    const spectrum = magnitudes.map((value) => Math.log1p(value * FULL_LEVEL / loudest));
    if (previous) {
      const flux = spectrum.reduce((sum, value, i) => sum + Math.max(0, value - previous[i]), 0) / spectrum.length;
      const usual = [...fluxes].sort((a, b) => a - b)[fluxes.length >> 1] ?? 0;
      if (flux > ATTACK_FLOOR && flux > usual * ATTACK_RATIO) attackAt = heard / sampleRate;
      fluxes = [...fluxes, flux].slice(-ATTACK_HISTORY);
    }
    previous = spectrum;
  }

  function readFrame() {
    const samples = ring.latest(size);
    const isSound = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / size) > MIN_RMS;
    const peaks = isSound ? findPeaks(magnitudeSpectrum(samples, window, rotations), sampleRate / size) : [];
    return { time: heard / sampleRate, peaks: options.isLine ? clearLow(peaks) : withoutThumps(peaks), attackAt };
  }

  /** The frame, with the strum that became known by then. */
  function withStrum(frame) {
    const due = strums.filter(({ time }) => time <= frame.time);
    strums = strums.slice(due.length);
    struckAt = due.at(-1)?.struckAt ?? struckAt;
    const strum = due.findLast(({ chords }) => chords);
    return strum ? { ...frame, struckAt, strum } : { ...frame, struckAt };
  }

  return {
    push(chunk) {
      const frames = [];
      strums = [...strums, ...strumReader.push(chunk)];
      const step = ATTACK_SIZE / 2;
      for (let at = 0; at < chunk.length;) {
        const count = Math.min(chunk.length - at, step - (heard % step));
        ring.push(chunk.subarray(at, at + count));
        at += count;
        heard += count;
        if (heard % step === 0 && ring.size >= ATTACK_SIZE) readAttack();
        if (heard % hop === 0 && ring.size >= size) frames.push(withStrum(readFrame()));
      }
      return frames;
    },
  };
}
