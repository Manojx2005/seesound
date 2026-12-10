import { createKFilter } from '../dsp/kWeighting.js';

const FLOOR_POWER = 1e-12;
export const loudness = (power) => power > FLOOR_POWER ? -0.691 + 10 * Math.log10(power) : null;
export const rmsDb = (power) => power > FLOOR_POWER ? 10 * Math.log10(power) : null;

function windowLoudness(blocks, length) {
  return blocks.length >= length ? loudness(blocks.slice(-length).reduce((sum, x) => sum + x, 0) / length) : null;
}

// The entering power in the momentary window is measured in 5 ms blocks.
// Comparing it to the recent baseline resolves rises before the 100 ms LUFS update.
export function accentRise(baseline, entering) {
  if (entering < 1e-9 || entering <= baseline * 3.9) return 0;
  return Math.max(6, 10 * Math.log10(entering / Math.max(FLOOR_POWER, baseline)));
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = p * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (idx - lo) * (sorted[hi] - sorted[lo]);
}

/** EBU Tech 3342 loudness range (LU) over gated 3-second short-term blocks. */
export function loudnessRange(shortTermHistory) {
  const aboveAbs = shortTermHistory.filter((lufs) => Number.isFinite(lufs) && lufs >= -70);
  if (aboveAbs.length < 10) return null;
  const meanPower = aboveAbs.reduce((sum, lufs) => sum + 10 ** (lufs / 10), 0) / aboveAbs.length;
  const relGate = 10 * Math.log10(Math.max(1e-12, meanPower)) - 20;
  const gated = aboveAbs.filter((lufs) => lufs >= relGate).sort((a, b) => a - b);
  if (gated.length < 4) return null;
  return Math.max(0, percentile(gated, 0.95) - percentile(gated, 0.1));
}

export function createLevelMeter(rate) {
  const filter = createKFilter(rate);
  let samples = 0;
  let nextAccent = Math.round(rate / 200);
  let nextUpdate = Math.round(rate / 10);
  let accentBlock = 1;
  let updateBlock = 1;
  let smallEnergy = 0;
  let energy = 0;
  let rawEnergy = 0;
  let blockPeak = 0;
  let smallCount = 0;
  let count = 0;
  let blocks = [];
  let rawBlocks = [];
  let shortTermHistory = [];
  let recent = [];
  let holdUntil = 0;
  let momentary = null;
  let shortTerm = null;
  let dynamics = null;

  function push(samplesIn) {
    let accent = { rise: 0, time: null };
    for (const x of samplesIn) {
      const power = filter(x) ** 2;
      const absX = Math.abs(x);
      if (absX > blockPeak) blockPeak = absX;
      rawEnergy += x * x;
      samples += 1;
      energy += power;
      smallEnergy += power;
      count += 1;
      smallCount += 1;
      if (samples === nextAccent) {
        const entering = smallEnergy / smallCount;
        const baseline = recent.reduce((sum, block) => sum + block, 0) / recent.length;
        const rise = recent.length === 4 && samples >= holdUntil ? accentRise(baseline, entering) : 0;
        if (rise > 0) {
          accent = { rise, time: samples / rate };
          holdUntil = samples + rate * 0.075;
        }
        recent = [...recent.slice(-3), entering];
        smallEnergy = smallCount = 0;
        nextAccent = Math.round(++accentBlock * rate / 200);
      }
      if (samples === nextUpdate) {
        blocks = [...blocks.slice(-29), energy / count];
        rawBlocks = [...rawBlocks.slice(-3), { meanSq: rawEnergy / count, peak: blockPeak }];
        momentary = windowLoudness(blocks, 4);
        shortTerm = windowLoudness(blocks, 30);
        if (shortTerm !== null) {
          shortTermHistory = [...shortTermHistory.slice(-199), shortTerm];
          const lra = loudnessRange(shortTermHistory);
          const peak400 = Math.max(...rawBlocks.map((b) => b.peak));
          const rms400 = Math.sqrt(rawBlocks.reduce((s, b) => s + b.meanSq, 0) / rawBlocks.length);
          const crest = rms400 > 1e-6 && peak400 > 0 ? Math.max(0, 20 * Math.log10(peak400 / rms400)) : 0;
          if (lra !== null) dynamics = { lra, crest };
        }
        energy = rawEnergy = blockPeak = count = 0;
        nextUpdate = Math.round(++updateBlock * rate / 10);
      }
    }
    return { momentary, shortTerm, accent, dynamics };
  }

  return { push };
}
