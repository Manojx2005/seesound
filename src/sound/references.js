import { calibration, clicks, tone, tuningCents } from './eval/synthetic.js';
import { makePhrase } from './eval/noteCases.js';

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
    id: 'reference/lufs-minus-23', label: '−23 LUFS at 1 kHz', samples: (rate) => calibration(-23, 5, rate),
    expected: { 'level.loudnessMomentary': '−23 LUFS', 'level.loudnessShortTerm': '−23 LUFS',
      'timbre.spectralCentroid': '1000 Hz' },
  },
  {
    id: 'reference/a4-432', label: 'A4 at 432 Hz', samples: (rate) => tone(432, 5, rate),
    expected: { 'pitch.classes[12]': 'A strongest', 'tuning.offsetCents': tuningCents(432).toFixed(1) + ' cents',
      'timbre.spectralCentroid': '432 Hz' },
  },
]);
