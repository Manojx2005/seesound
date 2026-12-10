import { HOP_SIZE } from '../frame.js';

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const hzToMidi = (hz, tuning) => 69 + 12 * Math.log2(hz / 440) - tuning / 100;

function nearestPeakMidi(peaks, targetMidi, tuning) {
  let best = null;
  let bestDist = 0.6;
  for (const { hz, amplitude } of peaks) {
    if (hz < 65 || hz > 4200) continue;
    const midi = hzToMidi(hz, tuning);
    const dist = Math.abs(midi - targetMidi);
    if (dist < bestDist && (!best || amplitude > best.amplitude * 0.5)) {
      bestDist = dist;
      best = { midi, amplitude };
    }
  }
  return best?.midi ?? null;
}

function linearSlope(points) {
  const n = points.length;
  let meanT = 0;
  let meanM = 0;
  for (const p of points) {
    meanT += p.t;
    meanM += p.midi;
  }
  meanT /= n;
  meanM /= n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    const dt = p.t - meanT;
    num += dt * (p.midi - meanM);
    den += dt * dt;
  }
  return { slope: den > 1e-9 ? num / den : 0, meanT, meanM };
}

function vibratoFromSeries(points, hopRate) {
  if (points.length < 24) return { raw: null, conf: 0 };
  const span = points.at(-1).t - points[0].t;
  if (span < 0.55) return { raw: null, conf: 0 };
  let minM = Infinity;
  let maxM = -Infinity;
  for (const p of points) {
    if (p.midi < minM) minM = p.midi;
    if (p.midi > maxM) maxM = p.midi;
  }
  // Large excursions indicate melodic movement (scales/leaps) rather than vibrato.
  if (maxM - minM >= 2.5) return { raw: null, conf: 0 };
  const expectedCount = span * hopRate + 1;
  if (points.length < expectedCount * 0.72) return { raw: null, conf: 0 };

  const { slope, meanT, meanM } = linearSlope(points);
  const n = points.length;
  const residual = new Float64Array(n);
  let energy = 0;
  for (let i = 0; i < n; i += 1) {
    const cents = (points[i].midi - (meanM + slope * (points[i].t - meanT))) * 100;
    residual[i] = cents;
    energy += cents * cents;
  }
  const depth = Math.SQRT2 * Math.sqrt(energy / n);
  if (depth < 8 || energy <= 1e-6) return { raw: null, conf: 0 };

  const minLag = Math.max(2, Math.floor(hopRate / 8.5));
  const maxLag = Math.min(Math.floor(n * 0.55), Math.ceil(hopRate / 3.5));
  if (maxLag <= minLag + 1) return { raw: null, conf: 0 };

  const corr = new Float64Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag += 1) {
    let prod = 0;
    let a = 0;
    let b = 0;
    for (let i = lag; i < n; i += 1) {
      const x = residual[i];
      const y = residual[i - lag];
      prod += x * y;
      a += x * x;
      b += y * y;
    }
    corr[lag] = a * b > 0 ? prod / Math.sqrt(a * b) : 0;
  }

  let bestLag = -1;
  let bestR = 0.48;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    const r = corr[lag];
    if (r >= bestR && r >= corr[lag - 1] && r >= corr[lag + 1]) {
      bestR = r;
      bestLag = lag;
    }
  }
  if (bestLag < 0) return { raw: null, conf: 0 };

  const left = corr[bestLag - 1];
  const right = corr[bestLag + 1];
  const curve = left - 2 * bestR + right;
  const shift = curve < 0 ? clamp(0.5 * (left - right) / curve, -0.5, 0.5) : 0;
  const rate = hopRate / (bestLag + shift);
  if (rate < 3.5 || rate > 8.5) return { raw: null, conf: 0 };
  return { raw: { rate, depth }, conf: clamp(bestR) };
}

export function createMelodyTracker(sampleRate) {
  const hopRate = sampleRate / HOP_SIZE;
  let voiced = false;
  let lastMidi = null;
  let pendingOctave = null;
  let history = [];
  let contourReading = { raw: null, conf: 0 };
  let vibratoReading = { raw: null, conf: 0 };

  function detectPitch({ frame, period, harm, tuning, activeNotes }) {
    const modelNotes = (activeNotes ?? []).filter(({ t1, conf }) => t1 === null && conf >= 0.6);
    if (modelNotes.length > 0) {
      const top = modelNotes.reduce((hi, note) => (note.midi > hi.midi ? note : hi), modelNotes[0]);
      const refined = nearestPeakMidi(frame.peaks, top.midi, tuning);
      voiced = true;
      pendingOctave = null;
      lastMidi = refined ?? (top.midi + (top.cents ?? 0) / 100);
      return { raw: lastMidi, conf: clamp(top.conf) };
    }
    const r = period?.r ?? 0;
    const f0 = period?.f0 ?? 0;
    const frac = harm?.fraction ?? 0;
    const inRange = f0 >= 65 && f0 <= 2100;
    const isVoiced = inRange && (voiced ? (r >= 0.38 && frac >= 0.16) : (r >= 0.48 && frac >= 0.22));
    if (!isVoiced) {
      voiced = false;
      pendingOctave = null;
      return { raw: null, conf: 0 };
    }
    let midi = hzToMidi(f0, tuning);
    // Reject single-hop octave glitches when continuing a voiced track.
    if (voiced && lastMidi !== null && Math.abs(Math.abs(midi - lastMidi) - 12) < 0.8 && r < 0.88) {
      if (pendingOctave !== null && Math.abs(midi - pendingOctave) < 0.8) {
        pendingOctave = null;
      } else {
        pendingOctave = midi;
        midi = lastMidi;
      }
    } else {
      pendingOctave = null;
    }
    voiced = true;
    lastMidi = midi;
    return { raw: midi, conf: clamp(0.65 * r + 0.35 * frac) };
  }

  function step({ frame, period, harm, tuning = 0, activeNotes = [], time, publishSlow = false }) {
    const melody = detectPitch({ frame, period, harm, tuning, activeNotes });
    history = history.filter(({ t }) => t >= time - 1.5);
    if (melody.raw !== null) history.push({ t: time, midi: melody.raw });
    if (publishSlow) {
      const contourPoints = history.filter(({ t }) => t >= time - 1.2);
      if (contourPoints.length >= 6 && contourPoints.at(-1).t - contourPoints[0].t >= 0.35) {
        const { slope } = linearSlope(contourPoints);
        contourReading = { raw: clamp(slope, -24, 24), conf: clamp(contourPoints.length / 25) };
      } else {
        contourReading = { raw: null, conf: 0 };
      }
      vibratoReading = vibratoFromSeries(history, hopRate);
    }
    return { melody, contour: contourReading, vibrato: vibratoReading };
  }

  return { step };
}
