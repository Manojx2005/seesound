import { describe, expect, it } from 'vitest';
import { DEMO, DEMO_TONES, renderDemo, renderDemoCycle } from '../src/ar/demoSong.js';
import { applyHarmonyEvents, initialHarmony } from '../src/harmony/state.js';
import { createHarmonyTracker } from '../src/harmony/tracker.js';

describe('demoSong', () => {
  it('renders a fast, deterministic, peak-normalized 8-second cycle', () => {
    const t0 = performance.now();
    const a = renderDemoCycle(48000);
    const elapsed = performance.now() - t0;
    const b = renderDemoCycle(48000);

    expect(a.length).toBe(48000 * 8);
    expect(elapsed).toBeLessThan(500);
    expect(a).toEqual(b);

    let peak = 0;
    for (let i = 0; i < a.length; i += 1) peak = Math.max(peak, Math.abs(a[i]));
    expect(peak).toBeGreaterThan(0.69);
    expect(peak).toBeLessThanOrEqual(0.701);

    expect(renderDemo(48000, 2).length).toBe(a.length * 2);
    expect(renderDemo(48000, 1).length).toBe(a.length);
    expect(Object.keys(DEMO_TONES)).toEqual(['C', 'Am', 'F', 'G']);
    expect(DEMO.bpm).toBe(120);
  });

  it('tracks ~120 BPM and detects C, Am, F, G in cyclic order through the real harmony tracker', () => {
    const sampleRate = 48000;
    const audio = renderDemo(sampleRate, 2);
    const tracker = createHarmonyTracker({ sampleRate });
    let state = initialHarmony;
    for (let i = 0; i < audio.length; i += 2048) {
      state = applyHarmonyEvents(state, tracker.push(audio.subarray(i, i + 2048)));
    }
    expect(state.bpm).toBeGreaterThanOrEqual(115);
    expect(state.bpm).toBeLessThanOrEqual(125);
    expect(state.count).toBeGreaterThan(20);
    const roots = state.changes.map((c) => c.root);
    const expected = [0, 9, 5, 7];
    for (const root of expected) expect(roots).toContain(root);
    for (let i = 1; i < roots.length; i += 1) {
      const prevIdx = expected.indexOf(roots[i - 1]);
      const currIdx = expected.indexOf(roots[i]);
      expect(currIdx).toBe((prevIdx + 1) % expected.length);
    }
  });
});
