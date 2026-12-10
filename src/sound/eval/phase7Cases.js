import { additive, calibration, chord, midiHz, seededNoise, tone } from './synthetic.js';
import { reverb } from './degrade.js';

const signal = (seconds, rate, fn) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => fn(i / rate, i));
const concat = (parts) => Float32Array.from(parts.flatMap((part) => Array.from(part)));

function fmVibrato(baseHz, rateHz, depthCents, seconds, rate, amplitude = 0.22) {
  let phase = 0;
  return signal(seconds, rate, (t) => {
    const hz = baseHz * 2 ** ((depthCents * Math.sin(2 * Math.PI * rateHz * t)) / 1200);
    phase += (2 * Math.PI * hz) / rate;
    return amplitude * Math.sin(phase);
  });
}

function envelopeTone(hz, attackSec, seconds, rate, amplitude = 0.25) {
  const lead = 0.2;
  return signal(seconds, rate, (t) => {
    if (t < lead) return 0;
    const dt = t - lead;
    const env = dt < attackSec ? dt / attackSec : 1;
    return amplitude * env * Math.sin(2 * Math.PI * hz * t);
  });
}

function meteredClicks(bpm, beatsPerBar, seconds, rate) {
  const random = seededNoise(41 + beatsPerBar * 7);
  const period = 60 / bpm;
  const offset = 0.15;
  return signal(seconds, rate, (t) => {
    if (t < offset) return 0;
    const beatIndex = Math.floor((t - offset) / period);
    const dt = (t - offset) - beatIndex * period;
    if (dt >= 0.032) return 0;
    const pos = beatIndex % beatsPerBar;
    const gain = pos === 0 ? 0.92 : (beatsPerBar === 4 && pos === 2 ? 0.48 : 0.22);
    return gain * Math.exp(-dt * 150) * random();
  });
}

function bursts(seconds, rate) {
  return signal(seconds, rate, (t) => {
    const cycle = t % 1.4;
    if (cycle < 0.08 || cycle > 0.16) return 0;
    const env = Math.sin((Math.PI * (cycle - 0.08)) / 0.08);
    return 0.45 * env * Math.sin(2 * Math.PI * 520 * t);
  });
}

export function phase7Cases(rate) {
  const cases = [];

  // Melody & voicing
  const melodySeq = [60, 64, 67, 69];
  cases.push({
    id: 'melody-phrase',
    samples: concat(melodySeq.map((midi) => tone(midiHz(midi), 0.5, rate, 0.25))),
    expected: { 'pitch.melody': { segments: melodySeq.map((midi, i) => ({ start: i * 0.5 + 0.08, end: (i + 1) * 0.5 - 0.05, midi })) } },
  });
  const unvoicedRand = seededNoise(99);
  const noiseClip = signal(1.3, rate, () => 0.18 * unvoicedRand());
  cases.push({
    id: 'unvoiced-noise',
    samples: noiseClip,
    expected: { 'pitch.melody': { unvoiced: true }, 'timbre.flatness': 1 },
  });

  // Contour (ascending & descending scales)
  const asc = [60, 62, 64, 65, 67, 69, 71, 72];
  cases.push({
    id: 'scale-up',
    samples: concat(asc.map((m) => tone(midiHz(m), 0.25, rate, 0.24))),
    expected: { 'pitch.contour': 1 },
  });
  cases.push({
    id: 'scale-down',
    samples: concat([...asc].reverse().map((m) => tone(midiHz(m), 0.25, rate, 0.24))),
    expected: { 'pitch.contour': -1 },
  });

  // Vibrato
  cases.push({
    id: 'vibrato-5.5',
    samples: fmVibrato(440, 5.5, 35, 2.2, rate),
    expected: { 'pitch.vibrato': { rate: 5.5, depth: 35 } },
  });
  cases.push({
    id: 'vibrato-6.5',
    samples: fmVibrato(330, 6.5, 45, 2.2, rate),
    expected: { 'pitch.vibrato': { rate: 6.5, depth: 45 } },
  });

  // Flatness (sine = 0), Rolloff, Sharpness (1 kHz = 1.0 acum), MFCC
  cases.push({
    id: 'pure-1kHz-timbre',
    samples: tone(1000, 1.2, rate, 0.2),
    expected: { 'timbre.flatness': 0, 'timbre.rolloff': 1000, 'timbre.sharpness': 1.0, 'timbre.mfcc[13]': true },
  });
  cases.push({
    id: 'additive-rolloff',
    samples: additive(500, [0.5, 0.25, 0.22], 1.2, rate),
    expected: { 'timbre.rolloff': 1000, 'timbre.mfcc[13]': true },
  });

  // 7 calibrated octave bands (-20 dBFS sines centered in each band)
  const bandCenters = [40, 125, 375, 1000, 3000, 5000, 8000];
  bandCenters.forEach((hz, band) => {
    cases.push({
      id: 'band-' + band,
      samples: tone(hz, 0.6, rate, Math.SQRT2 * 10 ** (-20 / 20)),
      expected: { 'timbre.bands[7]': { band, db: -20 } },
    });
  });

  // Attack time (linear 0->1 ramps: 10%..90% = 0.8 * ramp)
  for (const ms of [20, 60, 180]) {
    cases.push({
      id: 'attack-' + ms,
      samples: envelopeTone(440, ms / 1000, 1.2, rate),
      expected: { 'timbre.attack': 0.8 * ms },
    });
  }

  // Distortion ordering (clean vs saturated overdrive)
  const cleanTone = tone(330, 1.0, rate, 0.25);
  cases.push({ id: 'dist-clean', samples: cleanTone, expected: { 'timbre.distortion': 0 } });
  cases.push({
    id: 'dist-overdrive',
    samples: Float32Array.from(cleanTone, (x) => 0.35 * Math.tanh(12 * x)),
    expected: { 'timbre.distortion': 1 },
  });

  // Roughness ordering (pure sine < fifth < minor 2nd)
  cases.push({ id: 'rough-sine', samples: tone(440, 1.2, rate, 0.2), expected: { 'timbre.roughness': 0 } });
  cases.push({ id: 'rough-fifth', samples: chord([69, 76], 1.2, rate, 0.16), expected: { 'timbre.roughness': 1 } });
  cases.push({ id: 'rough-m2', samples: chord([69, 70], 1.2, rate, 0.16), expected: { 'timbre.roughness': 2 } });

  // EBU Tech 3342 loudness range (alternating -20 LUFS and -30 LUFS 4 s blocks -> LRA 10 LU)
  cases.push({
    id: 'dynamics-10lu',
    samples: concat([
      calibration(-20, 4, rate),
      calibration(-30, 4, rate),
      calibration(-20, 4, rate),
      calibration(-30, 4, rate),
    ]),
    expected: { 'level.dynamics': 10 },
  });

  // Meter (3/4 vs 4/4)
  for (const [bpm, beatsPerBar] of [[105, 3], [132, 3], [100, 4], [126, 4]]) {
    cases.push({
      id: `meter-${beatsPerBar}-${bpm}`,
      samples: meteredClicks(bpm, beatsPerBar, 8, rate),
      expected: { 'rhythm.meter': beatsPerBar },
    });
  }

  // Stereo pan (-1, -0.5, 0, +0.5, +1) & stereo width (mono 0, decorrelated 1)
  const monoSrcRand = seededNoise(51);
  const monoSrc = signal(0.8, rate, () => 0.25 * monoSrcRand());
  for (const pan of [-1, -0.5, 0, 0.5, 1]) {
    const theta = (Math.PI / 4) * (pan + 1);
    const left = Float32Array.from(monoSrc, (x) => x * Math.cos(theta));
    const right = Float32Array.from(monoSrc, (x) => x * Math.sin(theta));
    const mono = Float32Array.from(monoSrc, (_, i) => 0.5 * (left[i] + right[i]));
    cases.push({
      id: 'stereo-pan-' + pan,
      samples: mono,
      stereo: [left, right],
      expected: { 'space.pan': pan, ...(pan === 0 ? { 'space.width': 0 } : {}) },
    });
  }
  const rA = seededNoise(61);
  const rB = seededNoise(73);
  const wideL = signal(0.8, rate, () => 0.22 * rA());
  const wideR = signal(0.8, rate, () => 0.22 * rB());
  cases.push({
    id: 'stereo-wide',
    samples: Float32Array.from(wideL, (x, i) => 0.5 * (x + wideR[i])),
    stereo: [wideL, wideR],
    expected: { 'space.width': 1 },
  });

  // Reverb ordering (dry < 0.6s < 1.5s < 3.0s)
  const dryBursts = bursts(4.6, rate);
  cases.push({ id: 'reverb-dry', samples: dryBursts, expected: { 'space.reverb': 0 } });
  [0.6, 1.5, 3.0].forEach((rt, idx) => {
    cases.push({
      id: 'reverb-rt-' + rt,
      samples: reverb(dryBursts, rate, rt),
      expected: { 'space.reverb': idx + 1 },
    });
  });

  // Structure novelty (section change at 4.5 s)
  const secA = chord([57, 60, 64], 4.5, rate, 0.04);
  const secB = additive(523.25, [0.22, 0.16, 0.12, 0.08], 3.5, rate);
  cases.push({
    id: 'structure-change',
    samples: concat([secA, secB]),
    expected: { 'structure.novelty': { changeAt: 4.5 } },
  });

  // Structure energy trend (build-up vs breakdown)
  cases.push({
    id: 'energy-buildup',
    samples: signal(8, rate, (t) => {
      const frac = t / 8;
      const amp = 0.02 + 0.3 * frac * frac;
      return amp * (Math.sin(2 * Math.PI * 220 * t) + 0.6 * frac * Math.sin(2 * Math.PI * 880 * t));
    }),
    expected: { 'structure.energyTrend': 1 },
  });
  cases.push({
    id: 'energy-breakdown',
    samples: signal(8, rate, (t) => {
      const frac = 1 - t / 8;
      const amp = 0.02 + 0.3 * frac * frac;
      return amp * (Math.sin(2 * Math.PI * 220 * t) + 0.6 * frac * Math.sin(2 * Math.PI * 880 * t));
    }),
    expected: { 'structure.energyTrend': -1 },
  });

  return cases;
}
