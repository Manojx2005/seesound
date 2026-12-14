// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { debugRows } from '../src/ar/debugStats.js';
import { createHarmonyRun } from '../src/ar/harmonyRun.js';
import { estimateMelody, initialMelodyState, nextMelody, noteFromMidi } from '../src/ar/melody.js';
import { StageLight } from '../src/ar/StageLight.jsx';
import { gelColor, rightBeamFor } from '../src/visual/stageLight.js';

afterEach(cleanup);

function makeTone(hz, seconds, sampleRate = 48000) {
  const length = Math.ceil(seconds * sampleRate);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    out[i] = 0.25 * Math.sin(2 * Math.PI * hz * t)
      + 0.1 * Math.sin(4 * Math.PI * hz * t)
      + 0.05 * Math.sin(6 * Math.PI * hz * t);
  }
  return out;
}

describe('melody estimation and hysteresis', () => {
  it('estimates a 440 Hz tone with harmonics as A4 and returns null for silence or short buffers', () => {
    const a4 = estimateMelody(makeTone(440, 0.35, 48000), 48000);
    expect(a4).toEqual({ midi: 69, pc: 9, octave: 4, letter: 'A', accidental: '', name: 'A4' });
    expect(estimateMelody(new Float32Array(48000 * 0.35), 48000)).toBeNull();
    expect(estimateMelody(makeTone(440, 0.1, 48000), 48000)).toBeNull();
    expect(estimateMelody(null, 48000)).toBeNull();
  });

  it('requires two consecutive matches to switch and holds across brief dropouts', () => {
    const a4 = noteFromMidi(69);
    const c5 = noteFromMidi(72);

    let state = nextMelody(initialMelodyState, a4, 100);
    expect(state.current).toBeNull(); // 1st sighting only
    state = nextMelody(state, a4, 250);
    expect(state.current).toEqual(a4); // 2nd confirms

    // Sustained same note refreshes lastSeenAt
    state = nextMelody(state, a4, 400);
    expect(state.current).toEqual(a4);

    // Brief dropout (< 500 ms) holds A4
    state = nextMelody(state, null, 700);
    expect(state.current).toEqual(a4);

    // Single C5 sighting does not immediately flip while A4 is held
    state = nextMelody(state, c5, 800);
    expect(state.current).toEqual(a4);

    // Second C5 switches immediately
    state = nextMelody(state, c5, 950);
    expect(state.current).toEqual(c5);

    // Long silence (> 500 ms) clears the melody note
    state = nextMelody(state, null, 1600);
    expect(state.current).toBeNull();
  });

  it('runs periodically inside createHarmonyRun when enabled and skips when disabled', () => {
    const sampleRate = 48000;
    const tone = makeTone(440, 0.7, sampleRate);
    let clock = 0;
    const withMelody = createHarmonyRun({ sampleRate, enableMelody: true, now: () => { clock += 50; return clock; } });
    let detected = null;
    for (let i = 0; i < tone.length; i += 2048) {
      const res = withMelody.push(tone.subarray(i, i + 2048));
      if (res.melody) detected = res.melody;
    }
    expect(detected?.midi).toBe(69);
    expect(withMelody.stats().melodyMs).toBeGreaterThan(0);

    const noMelody = createHarmonyRun({ sampleRate, enableMelody: false });
    for (let i = 0; i < tone.length; i += 2048) {
      expect(noMelody.push(tone.subarray(i, i + 2048)).melody).toBeNull();
    }
    expect(noMelody.stats().melodyMs).toBe(0);
  });
});

describe('rightBeamFor and StageLight melody beam', () => {
  it('uses the melody note colour and label over the key fallback', () => {
    const a4 = noteFromMidi(69);
    const key = { tonic: 0, mode: 'major', label: 'C major' };

    expect(rightBeamFor(a4, key)).toEqual({ color: gelColor(9, 4), label: 'A', isMelody: true });
    expect(rightBeamFor(null, key)).toEqual({ color: gelColor(0, 4), label: null, isMelody: false });
    expect(rightBeamFor(null, null)).toBeNull();
  });

  it('renders the melody lamp label with .is-melody on StageLight and shows melody in debugRows', () => {
    const e5 = noteFromMidi(76);
    render(
      <StageLight
        chord={{ root: 0, quality: 'major' }}
        musicalKey={{ tonic: 0, mode: 'major', label: 'C major' }}
        melody={e5}
        beat={null}
      />,
    );
    const melodyLamp = document.querySelector('.stage-lamps li.is-melody');
    expect(melodyLamp).not.toBeNull();
    expect(melodyLamp.textContent).toBe('E');
    expect([...document.querySelectorAll('.stage-lamps li:not(.is-melody)')].map((el) => el.textContent)).toEqual(['C', 'E', 'G']);

    const rows = debugRows({ melody: e5 });
    expect(rows.find((r) => r.id === 'melody')?.value).toBe('E5');
  });
});
