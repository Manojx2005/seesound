// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { BeatPulse, HarmonyCard, useBeatFlashSetting } from '../src/components/Harmony.jsx';
import { harmonyColor } from '../src/harmony/colors.js';
import { BEAT_HISTORY, initialHarmony } from '../src/harmony/state.js';

afterEach(() => { cleanup(); localStorage.clear(); });

const aMinor = { root: 9, quality: 'minor', isClear: true, label: 'A minor' };
const cMajor = { tonic: 0, mode: 'major', label: 'C major' };
const beat = (id, chord = aMinor) => ({ id, time: id / 2, chord, key: cMajor, bpm: 120, color: chord?.isClear ? harmonyColor(chord.root, chord.quality) : null });
const cells = () => within(screen.getByRole('list', { name: 'Colours of the last beats' })).getAllByRole('listitem');

describe('HarmonyCard', () => {
  test('before anything is heard, shows empty slots and explains what will appear', () => {
    render(<HarmonyCard harmony={initialHarmony} isListening={false} />);
    expect(screen.getByText(/Start listening to see the key/)).toBeTruthy();
    expect(screen.getAllByText('—')).toHaveLength(3);
    expect(cells()).toHaveLength(BEAT_HISTORY);
    expect(cells().every((cell) => cell.textContent === '')).toBe(true);
  });

  test('while listening without a beat yet, says so', () => {
    render(<HarmonyCard harmony={{ ...initialHarmony, key: cMajor }} isListening />);
    expect(screen.getByText(/Listening for a steady beat/)).toBeTruthy();
    expect(screen.getByText('C major')).toBeTruthy();
  });

  test('shows key, chord and tempo, with beats filling the slots from the right', () => {
    const harmony = { key: cMajor, chord: aMinor, bpm: 119.6, beats: [beat(1), beat(2, { ...aMinor, isClear: false })], count: 2 };
    render(<HarmonyCard harmony={harmony} isListening />);
    expect(screen.getByText('C major')).toBeTruthy();
    expect(screen.getByText('Chord').nextSibling.textContent).toBe('A minor');
    expect(screen.getByText('120 BPM')).toBeTruthy();
    const all = cells();
    expect(all).toHaveLength(BEAT_HISTORY);
    expect(all.at(-2).textContent).toBe('A minor');
    expect(all.at(-1).textContent).toBe('no clear chord');
    expect(all.at(-1).querySelector('.is-new')).toBeTruthy();
    expect(all.at(-2).querySelector('.is-new')).toBeNull();
  });

  test('a new beat changes colours in place: the slot elements stay the same', () => {
    const harmony = (n) => ({ ...initialHarmony, beats: Array.from({ length: n }, (_, i) => beat(i + 1)), count: n });
    const { rerender } = render(<HarmonyCard harmony={harmony(BEAT_HISTORY)} isListening />);
    const before = cells();
    rerender(<HarmonyCard harmony={harmony(BEAT_HISTORY + 1)} isListening />);
    expect(cells()).toEqual(before);
  });

  test('the flash switch reports changes', () => {
    const onFlashChange = vi.fn();
    render(<HarmonyCard harmony={initialHarmony} isListening isFlashOn onFlashChange={onFlashChange} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Flash the screen on each beat' }));
    expect(onFlashChange).toHaveBeenCalledWith(false);
  });
});

describe('useBeatFlashSetting', () => {
  test('is on by default and remembers being switched off', () => {
    const { result } = renderHook(() => useBeatFlashSetting());
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    expect(renderHook(() => useBeatFlashSetting()).result.current[0]).toBe(false);
  });
});

describe('BeatPulse', () => {
  test('waits for the scheduled audio clock time before flashing', () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<BeatPulse beat={{ ...beat(1), flashAt: performance.now() + 50 }} />);
      expect(container.querySelector('.beat-pulse')).toBeNull();
      act(() => vi.advanceTimersByTime(60));
      expect(container.querySelector('.beat-pulse')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  test('keeps its timer and its flash through frequent re-renders of the same beat', () => {
    vi.useFakeTimers();
    let now = 1000;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const advance = (ms) => act(() => { now += ms; vi.advanceTimersByTime(ms); });
    try {
      const scheduled = { ...beat(1), flashAt: now + 50 };
      const { container, rerender } = render(<BeatPulse beat={scheduled} />);
      for (let i = 0; i < 3; i += 1) {
        advance(16); // the app re-renders on every animation frame
        rerender(<BeatPulse beat={scheduled} />);
      }
      now += 2; // a frame renders exactly when the beat is due, before its timer has run
      rerender(<BeatPulse beat={scheduled} />);
      act(() => vi.advanceTimersByTime(2)); // the timer catches up with the clock
      const pulse = container.querySelector('.beat-pulse');
      expect(pulse).toBeTruthy();
      advance(300); // well past the old 120 ms "due" window, while the fade may still run
      rerender(<BeatPulse beat={scheduled} />);
      expect(container.querySelector('.beat-pulse')).toBe(pulse);
    } finally {
      clock.mockRestore();
      vi.useRealTimers();
    }
  });

  test('flashes immediately when already due and skips stale beats', () => {
    const due = render(<BeatPulse beat={{ ...beat(1), flashAt: performance.now() - 10 }} />);
    expect(due.container.querySelector('.beat-pulse')).toBeTruthy();
    const stale = render(<BeatPulse beat={{ ...beat(2), flashAt: performance.now() - 200 }} />);
    expect(stale.container.querySelector('.beat-pulse')).toBeNull();
  });

  test('glows in the beat colour, timed to the tempo, and restarts on every beat', () => {
    const { container, rerender } = render(<BeatPulse beat={beat(1)} />);
    const first = container.querySelector('.beat-pulse');
    expect(first.style.getPropertyValue('--c')).toBe(harmonyColor(9, 'minor'));
    expect(first.style.getPropertyValue('--d')).toBe('400ms');
    expect(first.getAttribute('aria-hidden')).toBe('true');
    rerender(<BeatPulse beat={beat(2)} />);
    expect(container.querySelector('.beat-pulse')).not.toBe(first);
  });

  test('shows nothing without a coloured beat', () => {
    const { container } = render(<BeatPulse beat={null} />);
    expect(container.innerHTML).toBe('');
    render(<BeatPulse beat={beat(3, null)} />);
    expect(document.querySelector('.beat-pulse')).toBeNull();
  });
});
