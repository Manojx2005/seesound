import { describe, expect, test } from 'vitest';
import { hpssConfig, percussiveLoudness } from '../src/sound/dsp/hpss.js';

const median = (values) => values.toSorted((a, b) => a - b)[values.length >> 1];

/** The same measure written plainly: every median from a fresh sort. */
function plainly(history, { timeRadius, radius, weight }) {
  const center = history[timeRadius];
  const at = (bin) => center[Math.min(center.length - 1, Math.max(0, bin))];
  let drums = 0;
  let total = 0;
  for (let bin = 1; bin < center.length; bin += 1) {
    const energy = center[bin] ** 2 * weight[bin];
    if (energy <= 1e-12) continue;
    const h = median(history.map((spectrum) => spectrum[bin])) ** 2;
    const p = median(Array.from({ length: 2 * radius + 1 }, (_, i) => at(bin - radius + i))) ** 2;
    drums += energy * (p > 0 ? p / (h + p) : 0) ** 2;
    total += energy;
  }
  return total > 1e-8 ? 10 * Math.log10(Math.max(1e-10, drums / total)) : null;
}

describe('percussiveLoudness', () => {
  const config = hpssConfig(48000, 2048, 1024);
  const length = 2 * config.timeRadius + 1;
  let seed = 11;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  test('is exactly the measure with plain medians, also with silent and equal bins', () => {
    for (const make of [random, () => Math.round(random() * 3), () => (random() < 0.6 ? 0 : random())]) {
      const history = Array.from({ length }, () => Float64Array.from({ length: 1025 }, make));
      expect(percussiveLoudness(history, config)).toBe(plainly(history, config));
    }
  });

  test('waits for enough spectra, and says nothing about silence', () => {
    const silence = Array.from({ length }, () => new Float64Array(1025));
    expect(percussiveLoudness(silence.slice(1), config)).toBeNull();
    expect(percussiveLoudness(silence, config)).toBeNull();
  });
});
