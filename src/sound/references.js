import { calibration, clicks, tone, tuningCents } from './eval/synthetic.js';
import { makePhrase } from './eval/noteCases.js';

function harmonyCadence(rate) {
  const chords = [[48, 60, 64, 67], [50, 62, 65, 69, 72], [43, 55, 59, 62, 65], [40, 60, 64, 67, 71]];
  const score = chords.flatMap((notes, i) => notes.map((midi) => ({ midi, t0: i * 2000, t1: (i + 1) * 2000 + (i === 3 ? 800 : 0), strength: .13 })));
  const audio = makePhrase(score, 9, rate);
  const pulse = clicks(120, 9, rate, .45);
  return audio.map((sample, i) => sample + pulse[i]);
}

export const REFERENCES = Object.freeze([
  {
    id: 'reference/a4-440', label: 'A4 at 440 Hz', samples: (rate) => tone(440, 5, rate),
    expected: { 'pitch.classes[12]': 'A strongest', 'tuning.offsetCents': '0 cents',
      'timbre.spectralCentroid': '440 Hz', 'timbre.richness': '1 harmonic', 'notes.name': 'A4 / ラ4', 'pitch.height': '69 MIDI' },
  },
  {
    id: 'reference/c-major', label: 'C major triad',
    samples: (rate) => makePhrase([60, 64, 67].map((midi) => ({ midi, t0: 250, t1: 4500 })), 5, rate),
    expected: { 'harmony.chord': 'C major', 'pitch.classes[12]': 'C, E and G strongest',
      'notes.name': 'C4 / ド4, E4 / ミ4, G4 / ソ4' },
  },
  {
    id: 'reference/click-120', label: '120 BPM click track', samples: (rate) => clicks(120, 10, rate),
    expected: { 'rhythm.tempo': '120 BPM', 'rhythm.onsetRate': '2 events/s' },
  },
  {
    id: 'reference/click-180', label: '180 BPM click track', samples: (rate) => clicks(180, 9, rate),
    expected: { 'rhythm.tempo': '180 BPM', 'rhythm.onsetRate': '3 events/s' },
  },
  {
    id: 'reference/lufs-minus-23', label: '−23 LUFS at 1 kHz', samples: (rate) => calibration(-23, 5, rate),
    expected: { 'level.loudnessMomentary': '−23 LUFS', 'level.loudnessShortTerm': '−23 LUFS',
      'timbre.spectralCentroid': '1000 Hz' },
  },
  {
    id: 'reference/a4-432', label: 'A4 at 432 Hz', samples: (rate) => tone(432, 5, rate),
    expected: { 'pitch.classes[12]': 'A strongest', 'tuning.offsetCents': tuningCents(432).toFixed(1) + ' cents',
      'timbre.spectralCentroid': '432 Hz' },
  },
  {
    id: 'reference/harmony-cadence', label: 'C major cadence with sevenths', samples: harmonyCadence,
    expected: { 'harmony.chord': 'Cmaj7/E at the end', 'harmony.key': 'C major', 'pitch.bass': '40 MIDI at the end' },
  },
]);

const near = (target, tolerance) => (value) => typeof value === 'number' && Math.abs(value - target) <= tolerance;
const pitchClasses = (...expected) => (values) => Array.isArray(values)
  && values.map((power, index) => ({ power, index })).sort((a, b) => b.power - a.power)
    .slice(0, expected.length).every(({ power, index }) => power > 0 && expected.includes(index));
const noteNames = (...expected) => (value) => value?.names?.length === expected.length
  && expected.every((name) => value.names.some(({ letter }) => letter === name));
const calibratedLevel = {
  'level.loudnessMomentary': [.55, near(-23, .1)],
  'level.loudnessShortTerm': [3.08, near(-23, .1)],
};
const CHECKS = {
  'reference/a4-440': {
    'pitch.classes[12]': [.25, pitchClasses(9)], 'tuning.offsetCents': [.6, near(0, 3)],
    'timbre.spectralCentroid': [.25, near(440, 8.8)], 'timbre.richness': [.25, (value) => value?.count === 1],
    'notes.name': [1.7, noteNames('A4')], 'pitch.height': [.6, near(69, 1)],
  },
  'reference/c-major': {
    'pitch.classes[12]': [.45, pitchClasses(0, 4, 7)], 'harmony.chord': [.8, (value) => value?.symbol === 'C:maj'],
    'notes.name': [1.7, noteNames('C4', 'E4', 'G4')],
  },
  'reference/click-120': { 'rhythm.tempo': [4, (value) => near(120, 4.8)(value?.bpm ?? value)], 'rhythm.onsetRate': [2.5, near(2, .2)] },
  'reference/click-180': { 'rhythm.tempo': [4, (value) => near(180, 7.2)(value?.bpm ?? value)], 'rhythm.onsetRate': [2.5, near(3, .3)] },
  'reference/lufs-minus-23': { ...calibratedLevel, 'timbre.spectralCentroid': [.25, near(1000, 20)] },
  'reference/a4-432': {
    'pitch.classes[12]': [.25, pitchClasses(9)], 'tuning.offsetCents': [.6, near(tuningCents(432), 3)],
    'timbre.spectralCentroid': [.25, near(432, 8.64)],
  },
  'reference/harmony-cadence': {
    'harmony.chord': [6.5, (value) => value?.symbol === 'C:maj7/3'],
    'harmony.key': [6.5, (value) => value?.tonic === 0 && value.mode === 'major'],
    'pitch.bass': [6.5, near(40, 1)],
  },
};

/** Returns null for unscored learning moments, including the reference's warm-up. */
export function referenceComparison(clip, id, raw, elapsed) {
  const check = CHECKS[clip]?.[id];
  if (!check || !Number.isFinite(elapsed) || elapsed < check[0] || raw == null) return null;
  return Boolean(check[1](raw));
}
