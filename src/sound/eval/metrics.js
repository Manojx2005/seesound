const average = (values) => values.length ? values.reduce((sum, x) => sum + x, 0) / values.length : null;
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

function score(id, expected, trace) {
  const latest = get(trace.at(-1), id);
  switch (id) {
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
    const { observed, value, cause } = score(id, expected, trace);
    const { higher, target, correlation } = design[id];
    const passed = value !== null && (higher ? value >= target : value <= target);
    return { id, clip: clip.id, expected, observed, value, cause: passed || correlation ? null : cause };
  });
}

export function aggregate(details, metric) {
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
