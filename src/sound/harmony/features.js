import { CHORD_QUALITIES } from './chord.js';

const INTERVALS = ['Unison', 'Minor second', 'Major second', 'Minor third', 'Major third', 'Perfect fourth',
  'Tritone', 'Perfect fifth', 'Minor sixth', 'Major sixth', 'Minor seventh', 'Major seventh', 'Octave'];
const TIV_WEIGHTS = [3, 8, 11.5, 15, 14.5, 7.5];
const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };

export function intervalReadings(notes) {
  const valid = notes.filter(({ midi }) => Number.isInteger(midi) && midi >= 0 && midi <= 127);
  if (valid.length < 2) return null;
  const bins = new Float64Array(13);
  const counts = new Uint16Array(13);
  let total = 0;
  for (let i = 0; i < valid.length; i += 1) {
    for (let j = i + 1; j < valid.length; j += 1) {
      const difference = Math.abs(valid[i].midi - valid[j].midi);
      const distance = difference === 0 ? 0 : difference % 12 || 12;
      const weight = Math.max(.02, Math.min(valid[i].velocity ?? .5, valid[j].velocity ?? .5));
      bins[distance] += weight;
      counts[distance] += 1;
      total += weight;
    }
  }
  const intervals = Array.from(bins, (weight, semitones) => ({
    semitones, name: INTERVALS[semitones], weight: weight / total, pairs: counts[semitones],
  })).filter(({ pairs }) => pairs > 0).sort((a, b) => b.weight - a.weight);
  return { label: intervals.map(({ name }) => name).join(' · '), intervals };
}

/** Sethares' pairwise beating curve, with minimum partial amplitudes as weights. */
export function spectralConsonance(peaks) {
  const sorted = peaks.filter(({ hz, amplitude }) => Number.isFinite(hz) && hz > 0 && Number.isFinite(amplitude) && amplitude > 0)
    .sort((a, b) => b.amplitude - a.amplitude).slice(0, 18);
  if (!sorted.length) return null;
  let weighted = 0;
  let level = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length; j += 1) {
      const lower = Math.min(sorted[i].hz, sorted[j].hz);
      const x = .24 * Math.abs(sorted[i].hz - sorted[j].hz) / (.0207 * lower + 18.96);
      const loudness = Math.min(sorted[i].amplitude, sorted[j].amplitude);
      weighted += loudness * (Math.exp(-3.5 * x) - Math.exp(-5.75 * x));
      level += loudness;
    }
  }
  return 1 - Math.min(1, level > 0 ? weighted / (level * .182) : 0);
}

function tonalVector(pitches) {
  return TIV_WEIGHTS.flatMap((weight, i) => {
    const radians = 2 * Math.PI * (i + 1) / 12;
    const [x, y] = pitches.reduce(([re, im], pc) => [re + Math.cos(radians * pc), im + Math.sin(radians * pc)], [0, 0]);
    return [weight * x / pitches.length, weight * y / pitches.length];
  });
}

export function chordTension(chord, key) {
  if (!chord || !key) return null;
  const chordNotes = CHORD_QUALITIES[chord.quality].intervals.map((interval) => (interval + chord.root) % 12);
  const chordVector = tonalVector(chordNotes);
  const scale = SCALE[key.mode].map((degree) => (degree + key.tonic) % 12);
  const tonic = tonalVector(CHORD_QUALITIES[key.mode].intervals.map((degree) => (degree + key.tonic) % 12));
  const fullKey = tonalVector(scale);
  const distance = Math.hypot(...chordVector.map((value, i) => value - (.75 * tonic[i] + .25 * fullKey[i])));
  const foreign = chordNotes.filter((pc) => !scale.includes(pc)).length / chordNotes.length;
  return Math.min(1, distance / 25 + .25 * foreign);
}

export function harmonyChangeRate(times, elapsed) {
  const length = Math.min(8, elapsed);
  if (!(length > 0)) return 0;
  return times.filter((time) => time > elapsed - length && time <= elapsed).length / length;
}
