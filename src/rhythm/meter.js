import { energyNearBeat } from './grid.js';

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));

function beatSeries(envelope, dynamics, phase, period) {
  const values = [];
  for (let pos = phase; pos >= 0; pos -= period) {
    const e = energyNearBeat(envelope, pos, 2);
    const d = dynamics?.length ? energyNearBeat(dynamics, pos, 2) : e;
    values.push(0.5 * e + 0.5 * d);
  }
  return values.reverse();
}

function lagCorrelation(series, lag) {
  const n = series.length;
  if (n <= lag + 1) return 0;
  const mean = series.reduce((sum, x) => sum + x, 0) / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = lag; i < n; i += 1) {
    const a = series[i] - mean;
    const b = series[i - lag] - mean;
    num += a * b;
    denA += a * a;
    denB += b * b;
  }
  return denA * denB > 1e-12 ? num / Math.sqrt(denA * denB) : 0;
}

function accentContrast(series, beatsPerBar) {
  const buckets = Array.from({ length: beatsPerBar }, () => []);
  for (let i = 0; i < series.length; i += 1) buckets[i % beatsPerBar].push(series[i]);
  const means = buckets.map((arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0));
  const avg = means.reduce((s, x) => s + x, 0) / beatsPerBar;
  if (!(avg > 1e-9)) return 0;
  const max = Math.max(...means);
  const rest = (means.reduce((s, x) => s + x, 0) - max) / (beatsPerBar - 1);
  return clamp((max - rest) / (max + 1e-9));
}

/**
 * Distinguishes 3/4 vs 4/4 meter using bar-level beat-accent periodicity and downbeat contrast.
 */
export function estimateMeter(envelope, dynamics, tempo) {
  if (!tempo || !(tempo.period > 0)) return null;
  const beats = beatSeries(envelope, dynamics, tempo.phase, tempo.period);
  if (beats.length < 7) return null;

  const scoreFor = (m) => {
    const c1 = lagCorrelation(beats, m);
    const c2 = beats.length > 2 * m + 1 ? lagCorrelation(beats, 2 * m) : c1;
    const contrast = accentContrast(beats, m);
    return 0.45 * c1 + 0.15 * c2 + 0.4 * contrast;
  };

  const s3 = scoreFor(3);
  const s4 = scoreFor(4);
  const best = Math.max(s3, s4);
  const gap = Math.abs(s3 - s4);
  if (best < 0.08 && gap < 0.03) return null;
  const beatsPerBar = s3 > s4 + 0.015 ? 3 : 4;
  return {
    beatsPerBar,
    label: beatsPerBar + '/4',
    confidence: clamp(0.35 + 1.8 * gap + 0.35 * Math.max(0, best)),
  };
}
