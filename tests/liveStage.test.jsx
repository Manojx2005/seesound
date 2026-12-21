// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DEMO_NAME, DemoSongButton, loadDemoFile } from '../src/components/DemoSong.jsx';
import { initialHarmony } from '../src/harmony/state.js';
import { LiveStage } from '../src/visual/LiveStage.jsx';
import {
  CLOCK_BEATS, MAX_RIPPLES, NO_RIPPLES, RIPPLE_MS, beatClock, levelToIntensity, rippleShape, smoothToward, updateRipples,
} from '../src/visual/stageModel.js';

afterEach(cleanup);

describe('levelToIntensity and smoothToward', () => {
  test('decibel scale: silence 0, quiet music visible, loud music full', () => {
    expect(levelToIntensity(0)).toBe(0);
    expect(levelToIntensity(0.001)).toBe(0); // −60 dBFS
    expect(levelToIntensity(0.03)).toBeGreaterThan(0.4); // ≈ −30 dBFS, quiet music still glows
    expect(levelToIntensity(0.5)).toBe(1);
    expect(levelToIntensity(NaN)).toBe(0);
  });
  test('moves toward the target over time, not in one jump', () => {
    const step = smoothToward(0, 1, 16);
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThan(0.2);
    expect(smoothToward(0, 1, 5000)).toBeCloseTo(1, 3);
  });
});

describe('updateRipples', () => {
  const beat = (id, flashAt) => ({ id, color: '#ff0000', flashAt });

  test('a beat starts one ripple when its flash time arrives, and only once', () => {
    let state = updateRipples(NO_RIPPLES, beat(1, 1000), 990);
    expect(state.ripples).toHaveLength(0); // not yet due
    state = updateRipples(state, beat(1, 1000), 1000);
    expect(state.ripples.map((r) => r.id)).toEqual([1]);
    expect(updateRipples(state, beat(1, 1000), 1100)).toBe(state); // same beat, nothing new
    const later = updateRipples(state, beat(1, 1000), 1000 + RIPPLE_MS + 1);
    expect(later.ripples).toHaveLength(0);
    expect(updateRipples(later, beat(1, 1000), 5000).ripples).toHaveLength(0); // expired beat does not come back
  });

  test('keeps at most MAX_RIPPLES and ignores beats without colour', () => {
    let state = NO_RIPPLES;
    for (let id = 1; id <= MAX_RIPPLES + 3; id += 1) state = updateRipples(state, beat(id), id);
    expect(state.ripples).toHaveLength(MAX_RIPPLES);
    expect(updateRipples(NO_RIPPLES, { id: 9 }, 0)).toBe(NO_RIPPLES);
  });

  test('ripples grow and fade', () => {
    const ripple = { born: 0 };
    expect(rippleShape(ripple, 0)).toEqual({ radius: 0.18, alpha: 1 });
    const end = rippleShape(ripple, RIPPLE_MS);
    expect(end.radius).toBeCloseTo(1);
    expect(end.alpha).toBe(0);
  });
});

describe('beatClock', () => {
  test('newest beat at 12 o\'clock, older ones going back round, at most 16', () => {
    const beats = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, color: '#fff' }));
    const clock = beatClock(beats);
    expect(clock).toHaveLength(CLOCK_BEATS);
    expect(clock.at(-1)).toMatchObject({ id: 20, angle: -0, age: 0 });
    expect(clock[0]).toMatchObject({ id: 5, age: 1 });
  });
});

describe('LiveStage', () => {
  test('shows the chord name and key while listening, nothing before', () => {
    const harmony = {
      ...initialHarmony,
      key: { tonic: 9, mode: 'minor', label: 'A minor' },
      changes: [{ id: 1, root: 5, quality: 'major', label: 'F' }],
    };
    const { rerender } = render(<LiveStage harmony={harmony} level={0.1} isListening={false} />);
    expect(screen.queryByText('F')).toBeNull();
    expect(screen.getByText('Play some music and its chords appear here as light.')).toBeTruthy();
    rerender(<LiveStage harmony={harmony} level={0.1} isListening />);
    expect(screen.getByText('F')).toBeTruthy();
    expect(screen.getByText('in A minor')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeTruthy();
  });
});

describe('demo song', () => {
  test('loads the bundled file as an audio File', async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'audio/mpeg' }) }));
    const file = await loadDemoFile(fetchFn);
    expect(fetchFn.mock.calls[0][0]).toMatch(/demo\/demo-song\.mp3$/);
    expect(file.name).toBe(DEMO_NAME);
    expect(file.type).toBe('audio/mpeg');
  });

  test('a failed download is an error, not a silent no-op', async () => {
    await expect(loadDemoFile(async () => ({ ok: false, status: 404 }))).rejects.toThrow(/404/);
  });

  test('the button reports a failure in words', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 404 }));
    const onFile = vi.fn();
    render(<DemoSongButton isReady onFile={onFile} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try a demo song' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(onFile).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  test('the button hands the file over', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'audio/mpeg' }) }));
    const onFile = vi.fn();
    render(<DemoSongButton isReady onFile={onFile} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try a demo song' }));
    await waitFor(() => expect(onFile).toHaveBeenCalledTimes(1));
    vi.unstubAllGlobals();
  });
});
