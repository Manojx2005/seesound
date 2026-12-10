const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));

function featureVector({ chroma, bandsDb, loudness }) {
  const vec = new Float64Array(20);
  if (Array.isArray(chroma)) {
    let norm = 0;
    for (let i = 0; i < 12; i += 1) norm += chroma[i] * chroma[i];
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < 12; i += 1) vec[i] = chroma[i] / norm;
  }
  if (Array.isArray(bandsDb)) {
    let mean = 0;
    for (let i = 0; i < 7; i += 1) mean += bandsDb[i];
    mean /= 7;
    for (let i = 0; i < 7; i += 1) vec[12 + i] = (bandsDb[i] - mean) / 24;
  }
  vec[19] = Number.isFinite(loudness) ? clamp((loudness + 60) / 60) : 0;
  return vec;
}

function meanVector(items) {
  const out = new Float64Array(20);
  if (!items.length) return out;
  for (const item of items) {
    for (let i = 0; i < 20; i += 1) out[i] += item.vec[i];
  }
  for (let i = 0; i < 20; i += 1) out[i] /= items.length;
  return out;
}

function vectorDistance(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  let sq = 0;
  for (let i = 0; i < 19; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
    const d = a[i] - b[i];
    sq += d * d;
  }
  const cosine = na > 1e-9 && nb > 1e-9 ? 1 - clamp(dot / Math.sqrt(na * nb), -1, 1) : 0;
  const levelStep = Math.abs(a[19] - b[19]);
  const euclid = Math.sqrt(sq / 19);
  return clamp(0.55 * cosine + 0.6 * euclid + 1.1 * levelStep);
}

function olsSlope(pairs) {
  if (pairs.length < 4) return null;
  let meanT = 0;
  let meanY = 0;
  for (const [t, y] of pairs) {
    meanT += t;
    meanY += y;
  }
  meanT /= pairs.length;
  meanY /= pairs.length;
  let num = 0;
  let den = 0;
  for (const [t, y] of pairs) {
    const dt = t - meanT;
    num += dt * (y - meanY);
    den += dt * dt;
  }
  return den > 1e-6 ? num / den : null;
}

/** Tracks section novelty and 8-second energy build-up / breakdown trend on 0.5 s slow hops. */
export function createStructureTracker() {
  let history = [];

  function step({ time, chroma, bandsDb, loudness, onsetRate, centroid }) {
    history = history.filter((item) => item.time >= time - 10);
    history.push({
      time,
      vec: featureVector({ chroma, bandsDb, loudness }),
      loudness,
      onsetRate,
      logCentroid: Number.isFinite(centroid) && centroid > 20 ? Math.log2(centroid) : null,
    });

    const span = history.length > 1 ? history.at(-1).time - history[0].time : 0;
    let novelty = { raw: null, conf: 0 };
    if (span >= 3.0) {
      const recent = history.filter((item) => item.time >= time - 1.5);
      const past = history.filter((item) => item.time < time - 1.5 && item.time >= time - 5.5);
      if (recent.length >= 2 && past.length >= 3) {
        novelty = {
          raw: vectorDistance(meanVector(past), meanVector(recent)),
          conf: clamp(past.length / 6),
        };
      }
    }

    let energyTrend = { raw: null, conf: 0 };
    if (span >= 4.0) {
      const win = history.filter((item) => item.time >= time - 8.0);
      const slopes = [];
      const lSlope = olsSlope(win.filter((x) => Number.isFinite(x.loudness)).map((x) => [x.time, x.loudness]));
      if (lSlope !== null) slopes.push(lSlope / 1.8);
      const oSlope = olsSlope(win.filter((x) => Number.isFinite(x.onsetRate)).map((x) => [x.time, x.onsetRate]));
      if (oSlope !== null) slopes.push(oSlope / 0.75);
      const cSlope = olsSlope(win.filter((x) => Number.isFinite(x.logCentroid)).map((x) => [x.time, x.logCentroid]));
      if (cSlope !== null) slopes.push(cSlope / 0.35);
      if (slopes.length > 0) {
        const combined = slopes.reduce((sum, x) => sum + x, 0) / slopes.length;
        energyTrend = { raw: Math.tanh(combined), conf: clamp(span / 7) };
      }
    }

    return { novelty, energyTrend };
  }

  return { step };
}
