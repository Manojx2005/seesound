// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ChordDiagram, InstrumentSwitch, useInstrument } from '../src/learn/ChordDiagram.jsx';
import { PracticeBar } from '../src/learn/PracticeBar.jsx';
import { loopJump, loopRegion } from '../src/learn/practice.js';

const SEGMENTS = [0, 2, 4, 6, 8, 10].map((start) => ({ start, end: start + 2, root: 0, quality: 'major' }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('loopRegion', () => {
  test('covers the chord now and the three after it', () => {
    expect(loopRegion(SEGMENTS, 1)).toEqual({ start: 2, end: 10 });
  });
  test('stops at the last chord', () => {
    expect(loopRegion(SEGMENTS, 4)).toEqual({ start: 8, end: 12 });
  });
  test('needs a chord to start from', () => {
    expect(loopRegion(SEGMENTS, -1)).toBeNull();
    expect(loopRegion([], 0)).toBeNull();
    expect(loopRegion(null, 0)).toBeNull();
  });
});

describe('loopJump', () => {
  const region = { start: 2, end: 10 };
  test('jumps back once playback reaches the end', () => {
    expect(loopJump(10, region)).toBe(2);
    expect(loopJump(5, region)).toBeNull();
  });
  test('pulls playback back in if the user seeks well before the loop', () => {
    expect(loopJump(0.5, region)).toBe(2);
    expect(loopJump(1.9, region)).toBeNull(); // a tiny early start is fine
  });
  test('does nothing without a loop', () => {
    expect(loopJump(99, null)).toBeNull();
  });
});

describe('PracticeBar', () => {
  const fakePlayer = () => ({ currentTime: 3, playbackRate: 1, paused: true, play: vi.fn(() => Promise.resolve()) });

  test('slows the song down, keeps the pitch, and restores the speed when closed', () => {
    const player = fakePlayer();
    const { unmount } = render(<PracticeBar player={player} segments={SEGMENTS} currentIndex={1} />);
    fireEvent.click(screen.getByRole('radio', { name: '50%' }));
    expect(player.playbackRate).toBe(0.5);
    expect(player.preservesPitch).toBe(true);
    unmount();
    expect(player.playbackRate).toBe(1);
  });

  test('loops the current phrase and starts playing', () => {
    const player = fakePlayer();
    render(<PracticeBar player={player} segments={SEGMENTS} currentIndex={1} />);
    fireEvent.click(screen.getByRole('button', { name: 'Loop' }));
    expect(player.play).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Loop' }).getAttribute('aria-pressed')).toBe('true');
  });

  test('waits, disabled, without a charted file', () => {
    render(<PracticeBar player={null} segments={[]} currentIndex={-1} />);
    expect(screen.getByRole('radio', { name: '50%' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Loop' }).disabled).toBe(true);
  });

  test('cannot loop before the first chord', () => {
    render(<PracticeBar player={fakePlayer()} segments={SEGMENTS} currentIndex={-1} />);
    expect(screen.getByRole('button', { name: 'Loop' }).disabled).toBe(true);
  });
});

describe('ChordDiagram and InstrumentSwitch', () => {
  function HowToPlay({ chord }) {
    const [instrument, setInstrument] = useInstrument();
    return <><ChordDiagram chord={chord} instrument={instrument} /><InstrumentSwitch instrument={instrument} onChange={setInstrument} /></>;
  }

  test('shows the guitar fingering, and switches to piano', () => {
    const { rerender } = render(<HowToPlay chord={{ root: 9, quality: 'minor' }} />);
    expect(screen.getByRole('img', { name: /low string to high: x 0 2 2 1 0/ })).toBeTruthy();
    rerender(<HowToPlay chord={{ root: 5, quality: 'major' }} />);
    expect(screen.getByRole('img', { name: /low string to high: 1 3 3 2 1 1/ })).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Instrument' }), { target: { value: 'piano' } });
    expect(screen.getByRole('img', { name: 'Piano keys: F A C' })).toBeTruthy();
    expect(localStorage.getItem('seesound.learn.instrument')).toBe('piano');
  });

  test('keeps an empty box when there is no chord yet', () => {
    const { container } = render(<HowToPlay chord={null} />);
    expect(screen.queryAllByRole('img')).toHaveLength(0);
    expect(container.querySelector('.chord-shape')).toBeTruthy();
  });
});
