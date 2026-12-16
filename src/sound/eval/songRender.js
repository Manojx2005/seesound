// Real chord charts, rendered as a small band so the harmony detector can be scored on real progressions
// and timings (not only on authored test chords). Each song gets a seeded arrangement: a comping instrument
// (piano, strummed guitar, pad or arpeggio), a bass line on the annotated bass note, often a melody that
// leans on non-chord tones, and often drums. Pure and deterministic for a given seed.
import { parseHarte } from '../harmony/harte.js';
import { midiHz, seededNoise } from './synthetic.js';

export const COMPING = Object.freeze(['piano', 'guitar', 'pad', 'arpeggio']);
const TWO_PI = 2 * Math.PI;
const wrap = (pc) => ((pc % 12) + 12) % 12;

/** A number in [0, 1) from the seeded generator (which returns [-1, 1)). */
const unit = (random) => (random() + 1) / 2;
const pick = (random, items) => items[Math.min(items.length - 1, Math.floor(unit(random) * items.length))];

/** Close voicing of the chord's intervals with the lowest note at or above `floor`. */
export function voicing(root, intervals, floor = 52) {
  const base = floor + wrap(root - floor);
  return [...new Set(intervals.map((step) => base + (step >= 12 ? step - 12 : step)))].sort((a, b) => a - b);
}

/** The bass note's MIDI number in the E1–D#2… range (28–39), lifted an octave so it sits around 40–51. */
const bassMidi = (pc) => 40 + wrap(pc - 4);

function addTone(out, rate, { midi, start, end, level, partials, decay = 0, attack = .006, vibrato = 0 }) {
  const from = Math.max(0, Math.round(start * rate));
  const to = Math.min(out.length, Math.round(end * rate));
  const hz = midiHz(midi);
  if (hz * partials.length > rate / 2.2) partials = partials.slice(0, Math.max(1, Math.floor(rate / 2.2 / hz)));
  for (let i = from; i < to; i += 1) {
    const t = (i - from) / rate;
    const fade = decay > 0 ? Math.exp(-t / decay) : 1;
    if (fade < 1e-4) break; // decayed away
    const envelope = Math.min(1, t / attack, (to - i) / rate / .02) * fade;
    const phase = TWO_PI * hz * (t + (vibrato ? vibrato * Math.sin(TWO_PI * 5.2 * t) / (TWO_PI * 5.2) : 0));
    let sample = 0;
    for (let h = 0; h < partials.length; h += 1) sample += partials[h] * Math.sin((h + 1) * phase);
    out[i] += level * envelope * sample;
  }
}

/** Karplus–Strong plucked string. */
function addPluck(out, rate, { midi, start, end, level, random }) {
  const period = Math.max(2, Math.round(rate / midiHz(midi)));
  // A pick or finger excites mostly the lower partials: smooth the noise burst (circularly) before it rings.
  let buffer = Float32Array.from({ length: period }, () => random());
  for (let pass = 0; pass < 4; pass += 1) buffer = buffer.map((v, i) => (buffer[(i + period - 1) % period] + 2 * v + buffer[(i + 1) % period]) / 4);
  const mean = buffer.reduce((sum, v) => sum + v, 0) / period;
  const peak = buffer.reduce((max, v) => Math.max(max, Math.abs(v - mean)), 1e-9);
  buffer = buffer.map((v) => (v - mean) / peak);
  const from = Math.max(0, Math.round(start * rate));
  const to = Math.min(out.length, Math.round(end * rate));
  for (let i = from, k = 0; i < to; i += 1, k += 1) {
    const index = k % period;
    const next = (k + 1) % period;
    const value = buffer[index];
    buffer[index] = .4985 * (value + buffer[next]);
    out[i] += level * value * Math.min(1, (to - i) / rate / .02);
  }
}

function addNoiseHit(out, rate, { start, length, level, random, brightness }) {
  const from = Math.max(0, Math.round(start * rate));
  const to = Math.min(out.length, from + Math.round(length * rate));
  let low = 0;
  for (let i = from; i < to; i += 1) {
    const white = random();
    low += brightness * (white - low);
    out[i] += level * (white - low) * Math.exp(-(i - from) / rate / (length / 4));
  }
}

function addKick(out, rate, start, level) {
  const from = Math.max(0, Math.round(start * rate));
  const to = Math.min(out.length, from + Math.round(.18 * rate));
  let phase = 0;
  for (let i = from; i < to; i += 1) {
    const t = (i - from) / rate;
    phase += TWO_PI * (48 + 90 * Math.exp(-t / .03)) / rate;
    out[i] += level * Math.sin(phase) * Math.exp(-t / .06);
  }
}

const PIANO = [1, .45, .25, .12, .08, .05];
const PAD = [1, .5, .33, .25, .2, .16, .14];
const BASS = [1, .55, .3, .12];
const VOICE = [1, .35, .15, .06];

function beatTimes(start, end, beat) {
  const times = [];
  for (let t = start; t < end - .05; t += beat) times.push(t);
  return times;
}

function renderComp(out, rate, chord, style, beat, random, level) {
  const notes = voicing(chord.root, chord.intervals, 50 + Math.floor(unit(random) * 8));
  const times = beatTimes(chord.start, chord.end, beat);
  if (style === 'pad') {
    for (const midi of notes) addTone(out, rate, { midi, start: chord.start, end: chord.end, level: level * .55, partials: PAD, attack: .12 });
    return;
  }
  if (style === 'arpeggio') {
    const step = beat / 2;
    const order = [...notes, ...notes.slice(1, -1).reverse()];
    for (let t = chord.start, k = 0; t < chord.end - .03; t += step, k += 1) {
      addTone(out, rate, { midi: order[k % order.length], start: t, end: Math.min(chord.end, t + 4 * step), level, partials: PIANO, decay: .5 });
    }
    return;
  }
  for (const [n, time] of times.entries()) {
    const end = Math.min(chord.end, times[n + 1] ?? chord.end);
    if (style === 'piano') {
      if (n % 2 && unit(random) < .5) continue; // some beats tied over
      for (const midi of notes) addTone(out, rate, { midi, start: time, end: chord.end, level: level * .8, partials: PIANO, decay: .9 });
    } else {
      const down = n % 2 === 0;
      const strings = [notes[0] - 12, ...notes, notes[0] + 12].filter((m) => m >= 40);
      (down ? strings : [...strings].reverse()).forEach((midi, s) => addPluck(out, rate, {
        midi, start: time + s * .012, end, level: level * (down ? .9 : .55), random,
      }));
    }
  }
}

function renderBass(out, rate, chord, beat, random, level) {
  const midi = bassMidi(chord.bass);
  const fifth = midi + 7;
  for (const [n, time] of beatTimes(chord.start, chord.end, beat * 2).entries()) {
    const note = n % 2 && unit(random) < .3 ? fifth : midi;
    addTone(out, rate, { midi: note, start: time, end: Math.min(chord.end, time + beat * 2), level, partials: BASS, decay: .7 });
  }
}

function renderMelody(out, rate, chord, beat, random, level) {
  const tones = chord.intervals.map((step) => wrap(chord.root + step));
  for (const time of beatTimes(chord.start, chord.end, beat)) {
    if (unit(random) < .25) continue; // rests
    const tone = pick(random, tones);
    const passing = unit(random) < .3; // a whole step off the chord: the notes that fool chord detectors
    const pc = passing ? wrap(tone + (unit(random) < .5 ? 2 : -2)) : tone;
    const midi = 67 + wrap(pc - 7);
    addTone(out, rate, { midi, start: time, end: Math.min(chord.end, time + beat * .95), level, partials: VOICE, attack: .03, vibrato: .004 });
  }
}

function renderDrums(out, rate, start, end, beat, random, level) {
  for (const [n, time] of beatTimes(start, end, beat).entries()) {
    if (n % 2 === 0) addKick(out, rate, time, level);
    else addNoiseHit(out, rate, { start: time, length: .16, level: level * .7, random, brightness: .35 });
    for (const hat of [time, time + beat / 2]) addNoiseHit(out, rate, { start: hat, length: .05, level: level * .25, random, brightness: .9 });
  }
}

/** Timed Harte labels → scored blocks in the shape runHarmonyEval expects (no-chord and lone notes left out). */
export function chartBlocks(chords) {
  return chords.flatMap(({ start, end, label }) => {
    const chord = parseHarte(label);
    if (!chord?.quality || !(end > start)) return [];
    return [{ start, end, root: chord.root, quality: chord.quality, bass: chord.bass, intervals: chord.intervals }];
  });
}

/**
 * Render a chord chart. song = { id, seed, beat (seconds), chords: [{ start, end, label }] } with times from 0.
 * seed should be a well-spread 32-bit number (songBench hashes the song id): small seeds all pick similar arrangements.
 * Returns { id, arrangement, blocks, samples }.
 */
export function renderSong(song, rate = 48000) {
  const random = seededNoise(song.seed);
  const blocks = chartBlocks(song.chords);
  const duration = Math.max(0, ...song.chords.map(({ end }) => end)) + .3;
  const out = new Float32Array(Math.round(duration * rate));
  const arrangement = {
    comping: pick(random, COMPING), melody: unit(random) < .7, drums: unit(random) < .6,
    comp: .05 + .03 * unit(random), bass: .07 + .04 * unit(random), voice: .05 + .04 * unit(random), kit: .1 + .1 * unit(random),
  };
  const beat = Number.isFinite(song.beat) && song.beat > .25 && song.beat < 1.5 ? song.beat : .55;
  for (const chord of blocks) {
    renderComp(out, rate, chord, arrangement.comping, beat, random, arrangement.comp);
    renderBass(out, rate, chord, beat, random, arrangement.bass);
    if (arrangement.melody) renderMelody(out, rate, chord, beat, random, arrangement.voice);
  }
  if (arrangement.drums) renderDrums(out, rate, 0, duration - .3, beat, random, arrangement.kit);
  const peak = out.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
  if (peak > .9) for (let i = 0; i < out.length; i += 1) out[i] *= .9 / peak;
  return { id: song.id, arrangement, blocks: blocks.map(({ intervals, ...block }) => block), samples: out };
}
