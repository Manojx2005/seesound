const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const reading = (raw, conf = raw === null ? 0 : 1) => ({ raw, conf });

/** Lightweight stereo summary computed before mono mixing. Returns null for mono or single-sided mic interfaces. */
export function stereoStats(channels, isMicrophone = false) {
  if (!Array.isArray(channels) || channels.length < 2) return null;
  const left = channels[0];
  const right = channels[1];
  const n = Math.min(left.length, right.length);
  if (!n) return null;
  let powerL = 0;
  let powerR = 0;
  let cross = 0;
  for (let i = 0; i < n; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    powerL += l * l;
    powerR += r * r;
    cross += l * r;
  }
  if (isMicrophone && (powerL === 0 || powerR === 0)) return null;
  return { powerL: powerL / n, powerR: powerR / n, cross: cross / n };
}

/** Converts stereo energy/cross-correlation into space.pan (-1..+1) and space.width (0..1). */
export function stereoReadings(stereo) {
  if (!stereo) return { pan: reading(null), width: reading(null) };
  const { powerL, powerR, cross } = stereo;
  const total = powerL + powerR;
  if (!(total > 1e-12)) return { pan: reading(null), width: reading(null) };
  const pan = (2 / Math.PI) * Math.asin(clamp((powerR - powerL) / total, -1, 1));
  const geom = Math.sqrt(powerL * powerR);
  const corr = geom > 1e-15 ? clamp(cross / geom, -1, 1) : 1;
  const balance = (2 * geom) / total;
  const width = clamp(balance * (1 - corr));
  return { pan: reading(pan, 1), width: reading(width, 1) };
}

/** Estimates roominess (0 dry .. 1 long reverb) from post-transient energy decay slopes, fused with AST reverb cues. */
export function createReverbTracker(sampleRate) {
  const blockSize = Math.max(1, Math.round(sampleRate * 0.04));
  const blockSec = blockSize / sampleRate;
  let sumSq = 0;
  let count = 0;
  let smoothEnergy = 0;
  let prevDb = -90;
  let peakDb = -90;
  let decaying = false;
  let tail = [];
  let rt60Estimates = [];
  let dspReverb = null;

  function recordSlope(rt60) {
    rt60Estimates.push(clamp(rt60, 0, 4));
    if (rt60Estimates.length > 8) rt60Estimates.shift();
    const sorted = [...rt60Estimates].sort((a, b) => a - b);
    const medianRt = sorted[Math.floor(sorted.length / 2)];
    dspReverb = clamp(medianRt / 3);
  }

  function finishTail() {
    if (tail.length >= 2) {
      const drop = tail[0] - tail.at(-1);
      const span = (tail.length - 1) * blockSec;
      if (tail.length <= 2 && drop >= 22) {
        recordSlope(0.03);
      } else if (tail.length >= 3 && drop >= 3 && span >= 0.08) {
        const n = tail.length;
        const meanT = (n - 1) * 0.5 * blockSec;
        let meanD = 0;
        for (const d of tail) meanD += d;
        meanD /= n;
        let num = 0;
        let den = 0;
        for (let i = 0; i < n; i += 1) {
          const dt = i * blockSec - meanT;
          num += dt * (tail[i] - meanD);
          den += dt * dt;
        }
        const slope = den > 0 ? num / den : 0;
        if (slope < -4) recordSlope(-60 / slope);
      }
    }
    decaying = false;
    tail = [];
  }

  function stepBlock(energy) {
    const rawDb = energy > 1e-10 ? 10 * Math.log10(energy) : -100;
    // Fast attack, gentle smoothing across sparse early reflections; drop immediately on true silence.
    smoothEnergy = energy <= 1e-9 ? 0 : (energy > smoothEnergy ? energy : 0.65 * smoothEnergy + 0.35 * energy);
    const db = smoothEnergy > 1e-10 ? 10 * Math.log10(smoothEnergy) : -100;
    if (!decaying) {
      if (prevDb > -52 && db < prevDb - 1.0) {
        decaying = true;
        peakDb = prevDb;
        tail = [prevDb, rawDb <= -74 ? rawDb : db];
      }
    } else if (db > tail.at(-1) + 6.0 || db < peakDb - 40 || db < -74 || tail.length >= 30) {
      if (db <= tail.at(-1) + 6.0) tail.push(db);
      finishTail();
    } else {
      tail.push(db);
    }
    prevDb = db;
  }

  function push(samples, astReverb = null) {
    for (let i = 0; i < samples.length; i += 1) {
      const s = samples[i];
      sumSq += s * s;
      count += 1;
      if (count === blockSize) {
        stepBlock(sumSq / blockSize);
        sumSq = 0;
        count = 0;
      }
    }
    if (dspReverb !== null && Number.isFinite(astReverb)) {
      return reading(clamp(0.55 * dspReverb + 0.45 * astReverb), 0.75);
    }
    if (dspReverb !== null) return reading(dspReverb, 0.55);
    if (Number.isFinite(astReverb)) return reading(clamp(astReverb), 0.6);
    return reading(null);
  }

  return { push };
}
