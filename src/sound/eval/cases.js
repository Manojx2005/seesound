import { additive, calibration, chord, clicks, midiHz, seededNoise, tone, tuningCents } from './synthetic.js';
import { phase7Cases } from './phase7Cases.js';

export const RATE = 48000;
export const METRICS = {
  'level.rms': { label: 'Mean absolute dB error', target: 0.1, cost: 'level.rms' },
  'level.loudnessMomentary': { label: 'Mean absolute LU error', target: 0.1, cost: 'loudness' },
  'level.loudnessShortTerm': { label: 'Mean absolute LU error', target: 0.1, cost: 'loudness' },
  'level.accent': { label: 'Step recall within 30 ms', target: 0.95, higher: true, cost: 'loudness' },
  'timbre.spectralCentroid': { label: 'Mean relative error', target: 0.02, cost: 'timbre.spectralCentroid' },
  'timbre.harmonicity': { label: 'Mean absolute HNR error (dB)', target: 1, cost: 'timbre.harmonicity' },
  'timbre.percussiveLoudness': { label: 'Correlation with synthetic percussion stem ratio', target: 0.9, higher: true, correlation: true, cost: 'timbre.percussiveLoudness' },
  'timbre.richness': { label: 'Exact count accuracy', target: 1, higher: true, cost: 'timbre.richness' },
  'rhythm.onsetRate': { label: 'Mean relative rate error', target: 0.1, cost: 'rhythm.onsetRate' },
  'tuning.offsetCents': { label: 'Mean absolute tuning error (cents)', target: 3, cost: 'tuning.offsetCents' },
  'pitch.classes[12]': { label: 'Correct top pitch classes', target: 0.95, higher: true, cost: 'pitch.classes[12]' },
  'harmony.chord': { label: 'Exact triad accuracy', target: 0.8, higher: true, cost: 'harmony.chord' },
  'harmony.key': { label: 'Exact key accuracy on cadences', target: 0.75, higher: true, cost: 'harmony.key' },
  'rhythm.tempo': { label: 'Tempo Acc1 (±4%)', target: 0.75, higher: true, cost: 'tracker (shared)' },
  'rhythm.beat': { label: 'Beat F1 (±70 ms)', target: 0.8, higher: true, cost: 'tracker (shared)' },
  'rhythm.meter': { label: '3/4 vs 4/4 meter accuracy', target: 0.85, higher: true, cost: 'tracker (shared)' },
  'pitch.melody': { label: 'Voiced pitch & noise-rejection accuracy', target: 0.85, higher: true, cost: 'pitch.melody' },
  'pitch.contour': { label: 'Scale slope sign accuracy', target: 0.95, higher: true, cost: 'pitch.melody' },
  'pitch.vibrato': { label: 'FM rate (±0.3 Hz) & depth (±10 c) pass rate', target: 1, higher: true, cost: 'pitch.melody' },
  'timbre.flatness': { label: 'Mean absolute flatness error (sine/noise)', target: 0.02, cost: 'timbre.flatness' },
  'timbre.rolloff': { label: 'Mean relative rolloff error', target: 0.02, cost: 'timbre.rolloff' },
  'timbre.bands[7]': { label: 'Mean band-sine level error (dB)', target: 0.5, cost: 'timbre.bands[7]' },
  'timbre.mfcc[13]': { label: 'Mean correlation with reference MFCC', target: 0.99, higher: true, cost: 'timbre.mfcc[13]' },
  'timbre.attack': { label: 'Mean relative attack-time error', target: 0.1, cost: 'timbre.attack' },
  'timbre.distortion': { label: 'Clean vs overdriven ordering', target: 0.9, higher: true, ordered: true, cost: 'timbre.distortion' },
  'timbre.roughness': { label: 'Dyad roughness ordering', target: 1, higher: true, ordered: true, cost: 'timbre.roughness' },
  'timbre.sharpness': { label: 'Relative error vs DIN 1 kHz (1 acum)', target: 0.05, cost: 'timbre.sharpness' },
  'level.dynamics': { label: 'Mean absolute LRA error (LU)', target: 1, cost: 'loudness' },
  'space.pan': { label: 'Mean absolute stereo pan error', target: 0.05, cost: 'space.stereo' },
  'space.width': { label: 'Mean absolute stereo width error', target: 0.05, cost: 'space.stereo' },
  'space.reverb': { label: 'RT60 monotonic ordering', target: 1, higher: true, ordered: true, cost: 'space.reverb' },
  'structure.novelty': { label: 'Boundary hit within ±3 s', target: 1, higher: true, cost: 'structure' },
  'structure.energyTrend': { label: 'Build-up / breakdown sign accuracy', target: 1, higher: true, cost: 'structure' },
};

const stats = (samples) => samples.reduce((sum, x) => sum + x * x, 0);
export const beatTimes = (bpm, seconds) => Array.from({ length: Math.ceil((seconds - 0.15) * bpm / 60) }, (_, i) => 0.15 + (i * 60) / bpm);
const sequence = (samples) => Float32Array.from(samples.flatMap((part) => Array.from(part)));

function loudnessCases() {
  const tests = [-23, -33].map((lufs) => ({
    id: 'mono-1kHz-' + lufs, samples: calibration(lufs, 3.5, RATE),
    expected: { 'level.rms': lufs, 'level.loudnessMomentary': lufs, 'level.loudnessShortTerm': lufs, 'timbre.spectralCentroid': 1000 },
  }));
  const steps = [0.75, 1.71, 2.79, 3.91, 4.72];
  tests.push({
    id: 'amplitude-steps', expected: { 'level.accent': steps },
    samples: tone(1000, 6, RATE, 0.009).map((x, i) => x * 2 ** steps.filter((step) => i >= Math.round(step * RATE)).length),
  });
  return tests;
}

function timbreCases() {
  const tests = [[0.4], [0.4, 0.2, 0.1], [0.4, 0.2, 0.1, 0.05, 0.025]].map((partials) => ({
    id: 'partials-' + partials.length, samples: additive(440, partials, 1.1, RATE), expected: { 'timbre.richness': partials.length },
  }));
  for (const hnr of [5, 10, 15]) {
    const random = seededNoise(19);
    tests.push({
      id: 'sine-and-noise-' + hnr,
      samples: tone(440, 2, RATE).map((x) => x + Math.sqrt(0.06 * 10 ** (-hnr / 10)) * random()),
      expected: { 'timbre.harmonicity': hnr },
    });
  }
  for (const amplitude of [0.08, 0.16, 0.32, 0.64]) {
    const pure = tone(440, 3.5, RATE, 0.14);
    const stem = clicks(120, 3.5, RATE, amplitude);
    const i = Math.round(2.65 * RATE);
    const n = 2048;
    tests.push({ id: 'tone-and-clicks-' + amplitude, samples: pure.map((x, j) => x + stem[j]),
      expected: { 'timbre.percussiveLoudness': 10 * Math.log10(stats(stem.slice(i, i + n)) / (stats(pure.slice(i, i + n)) + stats(stem.slice(i, i + n)))) } });
  }
  return tests;
}

function pitchCases() {
  return [
    ...[415, 432, 435, 440, 442, 446].map((hz) => ({
      id: 'a-' + hz, samples: tone(hz, 2.1, RATE), expected: {
        'tuning.offsetCents': ((tuningCents(hz) + 150) % 100) - 50,
        'pitch.classes[12]': [Math.round(69 + tuningCents(hz) / 100) % 12],
        'timbre.spectralCentroid': hz,
      },
    })),
    ...Array.from({ length: 12 }, (_, root) => ({
      id: 'note-' + root, samples: tone(midiHz(60 + root), 1.1, RATE), expected: { 'pitch.classes[12]': [root] },
    })),
    ...Array.from({ length: 24 }, (_, i) => {
      const root = i % 12;
      const third = i < 12 ? 4 : 3;
      return { id: 'triad-' + i, samples: chord([60 + root, 60 + root + third, 67 + root], 1.6, RATE),
        expected: { 'pitch.classes[12]': [root, (root + third) % 12, (root + 7) % 12],
          'harmony.chord': { root, quality: i < 12 ? 'major' : 'minor' } } };
    }),
  ];
}

export function syntheticCases() {
  const pulse = [90, 120, 180].map((bpm) => ({
    id: 'click-' + bpm, samples: clicks(bpm, 8, RATE), expected: {
      'rhythm.onsetRate': bpm / 60, 'rhythm.tempo': bpm, 'rhythm.beat': beatTimes(bpm, 8),
    },
  }));
  const cadence = [0, 2, 7, 9].map((tonic) => {
    const progression = [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]];
    const parts = progression.map((notes, i) => chord(notes.map((n) => n + 60 + tonic), i === 3 ? 2.8 : 1.2, RATE));
    return { id: 'cadence-' + tonic, samples: sequence(parts), expected: { 'harmony.key': { tonic, mode: 'major' } } };
  });
  return [...loudnessCases(), ...pulse, ...pitchCases(), ...timbreCases(), ...cadence, ...phase7Cases(RATE)];
}
