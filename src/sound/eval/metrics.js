import { buildAnalysisFrame, createFrameCache, FFT_SIZE } from '../frame.js';
import { computeMfcc } from '../extractors/timbreExtra.js';

const average = (values) => values.length ? values.reduce((sum, x) => sum + x, 0) / values.length : null;
const correlation = (a, b) => {
  const ma = average(a);
  const mb = average(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] - ma;
    const y = b[i] - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  return da * db > 0 ? num / Math.sqrt(da * db) : null;
};
const top = (values, n) => values.map((value, pc) => ({ value, pc })).sort((a, b) => b.value - a.value).slice(0, n).map(({ pc }) => pc);
const sharedCategory = (a, b) => Number(a != null && Object.entries(b).every(([key, value]) => a[key] === value));

function align(found, expected, tolerance) {
  const remaining = new Set(expected);
  let matched = 0;
  for (const hit of found) {
    const closest = [...remaining].reduce((best, candidate) =>
      Math.abs(candidate - hit) < Math.abs(best - hit) ? candidate : best, Infinity);
    if (Math.abs(closest - hit) <= tolerance) {
      remaining.delete(closest);
      matched += 1;
    }
  }
  return matched;
}

const get = (frame, id) => frame.params[id].raw;

function score(id, expected, trace, clip) {
  const latest = get(trace.at(-1), id);
  switch (id) {
    case 'pitch.melody': {
      if (expected.unvoiced) {
        const hops = trace.slice(4);
        const unvoiced = hops.filter((frame) => get(frame, id) === null).length;
        const rate = hops.length ? unvoiced / hops.length : 0;
        return { observed: rate, value: rate, cause: 'False voicing on unvoiced noise' };
      }
      let total = 0;
      let ok = 0;
      for (const seg of expected.segments) {
        const hops = trace.filter((frame) => frame.t / 1000 >= seg.start && frame.t / 1000 <= seg.end);
        for (const frame of hops) {
          total += 1;
          const m = get(frame, id);
          if (m !== null && Math.abs(m - seg.midi) <= 0.5) ok += 1;
        }
      }
      const acc = total ? ok / total : 0;
      return { observed: acc, value: acc, cause: 'Melody pitch or voicing mismatch' };
    }
    case 'pitch.contour': {
      const value = latest !== null && Math.sign(latest) === expected && Math.abs(latest) > 0.5 ? 1 : 0;
      return { observed: latest, value, cause: 'Contour slope sign disagreed with scale direction' };
    }
    case 'pitch.vibrato': {
      const ok = latest !== null && Math.abs(latest.rate - expected.rate) <= 0.3 && Math.abs(latest.depth - expected.depth) <= 10;
      return { observed: latest, value: Number(ok), cause: 'Vibrato rate or depth outside tolerance' };
    }
    case 'timbre.flatness': {
      const observed = average(trace.slice(-20).map((frame) => get(frame, id)).filter(Number.isFinite));
      return { observed, value: observed === null ? null : Math.abs(observed - expected), cause: 'Flatness departed from sine/noise reference' };
    }
    case 'timbre.rolloff': {
      const observed = average(trace.slice(-20).map((frame) => get(frame, id)).filter(Number.isFinite));
      return { observed, value: observed === null ? null : Math.abs(observed / expected - 1), cause: 'Rolloff deviated from spectral target' };
    }
    case 'timbre.bands[7]': {
      const observed = Array.isArray(latest) ? latest[expected.band] : null;
      return { observed, value: observed === null ? null : Math.abs(observed - expected.db), cause: 'Octave band level calibration error' };
    }
    case 'timbre.mfcc[13]': {
      if (!Array.isArray(latest) || !clip?.samples) return { observed: null, value: null, cause: 'MFCC unavailable' };
      const rate = 48000;
      const tail = clip.samples.subarray(Math.max(0, clip.samples.length - FFT_SIZE));
      if (tail.length < FFT_SIZE) return { observed: null, value: null, cause: 'Short clip' };
      const refFrame = buildAnalysisFrame(tail, rate, createFrameCache(rate));
      const ref = computeMfcc(refFrame.spectrum, refFrame.power, rate, FFT_SIZE);
      const r = ref ? correlation(latest, ref) : null;
      return { observed: r, value: r, cause: 'MFCC diverged from reference DCT-II mel' };
    }
    case 'timbre.attack': {
      const observed = latest?.ms ?? null;
      return { observed, value: observed === null ? null : Math.abs(observed / expected - 1), cause: 'Attack duration error exceeded 10%' };
    }
    case 'timbre.distortion': {
      const observed = average(trace.slice(-20).map((frame) => get(frame, id)).filter(Number.isFinite));
      return { observed, value: null, cause: 'Distortion ordering failed' };
    }
    case 'timbre.roughness': {
      const observed = average(trace.slice(-20).map((frame) => get(frame, id)).filter(Number.isFinite));
      return { observed, value: null, cause: 'Roughness ordering failed' };
    }
    case 'timbre.sharpness': {
      const observed = average(trace.slice(-20).map((frame) => get(frame, id)).filter(Number.isFinite));
      return { observed, value: observed === null ? null : Math.abs(observed / expected - 1), cause: 'Sharpness departed from 1 acum reference' };
    }
    case 'level.dynamics': {
      const observed = latest?.lra ?? null;
      return { observed, value: observed === null ? null : Math.abs(observed - expected), cause: 'LRA deviated from EBU 3342 target' };
    }
    case 'rhythm.meter': {
      const observed = latest?.beatsPerBar ?? null;
      return { observed, value: Number(observed === expected), cause: 'Meter grouping mismatch' };
    }
    case 'space.pan':
    case 'space.width': {
      const observed = average(trace.slice(-15).map((frame) => get(frame, id)).filter(Number.isFinite));
      return { observed, value: observed === null ? null : Math.abs(observed - expected), cause: 'Stereo spatial estimate deviated from target' };
    }
    case 'space.reverb': {
      const observed = average(trace.slice(-30).map((frame) => get(frame, id)).filter(Number.isFinite));
      return { observed, value: null, cause: 'Reverb ordering failed' };
    }
    case 'structure.novelty': {
      const before = average(trace.filter((f) => f.t >= 3100 && f.t <= expected.changeAt * 1000 - 200).map((f) => get(f, id)).filter(Number.isFinite));
      const after = Math.max(0, ...trace.filter((f) => f.t >= expected.changeAt * 1000 && f.t <= (expected.changeAt + 3) * 1000)
        .map((f) => get(f, id)).filter(Number.isFinite));
      const ok = before !== null && before < 0.25 && after > 0.45 && after > before + 0.25;
      return { observed: after, value: Number(ok), cause: 'Section change novelty did not peak cleanly' };
    }
    case 'structure.energyTrend': {
      const value = latest !== null && Math.sign(latest) === expected && Math.abs(latest) >= 0.15 ? 1 : 0;
      return { observed: latest, value, cause: 'Energy trend sign disagreed with build/breakdown' };
    }
    case 'pitch.classes[12]': {
      const observed = top(latest, expected.length);
      return { observed, value: Number(observed.every((note) => expected.includes(note))), cause: 'Peak-to-chroma assignment' };
    }
    case 'harmony.chord':
      return { observed: latest?.label ?? null, value: sharedCategory(latest, expected), cause: 'Tracker chroma or triad template' };
    case 'harmony.key': {
      const interval = latest ? (latest.tonic - expected.tonic + 12) % 12 : null;
      const cause = !latest ? 'Key unavailable' : interval === 0 ? 'Parallel mode'
        : interval === 7 ? 'Dominant' : interval === 9 && latest.mode !== expected.mode ? 'Relative minor' : 'Different key';
      return { observed: latest?.label ?? null, value: sharedCategory(latest, expected), cause };
    }
    case 'rhythm.tempo': {
      const bpm = latest?.bpm ?? latest;
      const ratio = bpm / expected;
      const cause = bpm === null ? 'Pulse unavailable' : ratio < 0.52 && ratio > 0.48 ? 'Half-time'
        : ratio < 2.08 && ratio > 1.92 ? 'Double-time' : 'Tempo outside ±4%';
      return { observed: bpm, value: Number(Math.abs(ratio - 1) <= 0.04), cause };
    }
    case 'rhythm.beat': {
      const found = [...new Set(trace.flatMap((frame) => get(frame, id)?.time ?? []))];
      const actual = expected.filter((beat) => beat >= 3.1 && beat <= trace.at(-1).t / 1000);
      const matched = align(found, actual, 0.07);
      return { observed: found, value: 2 * matched / (actual.length + found.length), cause: 'Beat phase, missed or extra beat' };
    }
    case 'level.accent': {
      const hits = trace.flatMap((frame) => get(frame, id).time ?? []);
      const matched = expected.filter((time) => hits.some((hit) => hit >= time && hit <= time + 0.03)).length;
      return { observed: hits, value: matched / expected.length, cause: 'Missed or late accent' };
    }
    case 'rhythm.onsetRate': {
      const observed = average(trace.filter((frame) => frame.t > 4000).map((frame) => get(frame, id)));
      return { observed, value: Math.abs(observed / expected - 1), cause: 'Missed or extra onset peaks' };
    }
    case 'timbre.harmonicity': {
      const observed = average(trace.slice(-50).map((frame) => get(frame, id)?.hnr).filter(Number.isFinite));
      return { observed, value: observed === null ? null : Math.abs(observed - expected), cause: 'Autocorrelation peak bias' };
    }
    case 'timbre.percussiveLoudness': {
      const observed = average(trace.slice(-75).map((frame) => get(frame, id)).filter(Number.isFinite));
      return { observed, value: null, cause: 'Median-mask split or K-weighting differs from the isolated stem ratio' };
    }
    case 'timbre.richness':
      return { observed: latest?.count ?? null, value: Number(latest?.count === expected), cause: 'Missing or extra harmonic peaks' };
    case 'timbre.spectralCentroid':
      return { observed: latest, value: latest === null ? null : Math.abs(latest / expected - 1), cause: 'Spectral energy shifted from the clean tone' };
    default:
      return { observed: latest, value: latest === null ? null : Math.abs(latest - expected), cause: 'Signal level or spectral peak departed from the clean target' };
  }
}

export function scoreCase(clip, trace, design) {
  return Object.entries(clip.expected).map(([id, expected]) => {
    const { observed, value, cause } = score(id, expected, trace, clip);
    const { higher, target, correlation: isCorr, ordered } = design[id];
    const passed = value !== null && (higher ? value >= target : value <= target);
    return { id, clip: clip.id, expected, observed, value, cause: passed || isCorr || ordered ? null : cause };
  });
}

export function aggregate(details, metric) {
  if (metric.ordered) {
    const valid = details.filter(({ observed }) => Number.isFinite(observed));
    let total = 0;
    let correct = 0;
    for (let i = 0; i < valid.length; i += 1) {
      for (let j = i + 1; j < valid.length; j += 1) {
        if (valid[i].expected === valid[j].expected) continue;
        total += 1;
        const ok = valid[i].expected < valid[j].expected
          ? valid[i].observed < valid[j].observed
          : valid[i].observed > valid[j].observed;
        if (ok) correct += 1;
      }
    }
    return total > 0 ? correct / total : null;
  }
  if (metric.correlation) {
    const pairs = details.filter(({ observed }) => observed !== null);
    const a = average(pairs.map(({ observed }) => observed));
    const b = average(pairs.map(({ expected }) => expected));
    const x = pairs.map(({ observed }) => observed - a);
    const y = pairs.map(({ expected }) => expected - b);
    const scale = Math.hypot(...x) * Math.hypot(...y);
    return scale > 0 ? x.reduce((sum, v, i) => sum + v * y[i], 0) / scale : null;
  }
  return average(details.map(({ value }) => value).filter(Number.isFinite));
}
