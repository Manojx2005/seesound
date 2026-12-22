// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DEMO_NAME, DemoSongButton, loadDemoFile } from '../src/components/DemoSong.jsx';
import { initialHarmony } from '../src/harmony/state.js';
import { LiveStage, nameSize } from '../src/visual/LiveStage.jsx';
import { levelToIntensity } from '../src/visual/stageModel.js';

afterEach(cleanup);

describe('levelToIntensity', () => {
  test('decibel scale: silence 0, quiet music visible, loud music full', () => {
    expect(levelToIntensity(0)).toBe(0);
    expect(levelToIntensity(0.001)).toBe(0); // −60 dBFS
    expect(levelToIntensity(0.03)).toBeGreaterThan(0.4); // ≈ −30 dBFS, quiet music still glows
    expect(levelToIntensity(0.5)).toBe(1);
    expect(levelToIntensity(NaN)).toBe(0);
  });
});

describe('LiveStage', () => {
  test('shows the chord name and key while listening, nothing before', () => {
    const harmony = {
      ...initialHarmony,
      key: { tonic: 9, mode: 'minor', label: 'A minor' },
      changes: [{ id: 1, root: 5, quality: 'major', label: 'F' }],
    };
    const { rerender } = render(<LiveStage harmony={harmony} isListening={false} />);
    expect(screen.queryByText('F')).toBeNull();
    expect(document.querySelector('.big-chord').textContent.trim()).toBe(''); // no giant dash
    expect(screen.getByText('Play some music')).toBeTruthy();
    rerender(<LiveStage harmony={harmony} isListening />);
    expect(screen.getByText('F')).toBeTruthy();
    expect(screen.getByText('A minor')).toBeTruthy();
    expect(screen.getByText('–')).toBeTruthy(); // no next chord yet: its place is kept
    rerender(<LiveStage harmony={{ ...harmony, count: 6 }} next={{ root: 0, quality: 'major' }} isListening />);
    expect(screen.getByText('C')).toBeTruthy();
    expect([...document.querySelectorAll('.beat-dots i')].map((dot) => dot.className)).toEqual(['', 'is-on', '', '']);
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeTruthy();
  });
});

describe('nameSize', () => {
  test('long chord names are set smaller so they stay on one line', () => {
    expect(['C', 'F♯m', 'Cmaj7', 'F♯maj7/C♯'].map(nameSize)).toEqual(['large', 'large', 'medium', 'small']);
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
    fireEvent.click(screen.getByRole('button', { name: 'Try a demo' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(onFile).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  test('the button hands the file over', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'audio/mpeg' }) }));
    const onFile = vi.fn();
    render(<DemoSongButton isReady onFile={onFile} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try a demo' }));
    await waitFor(() => expect(onFile).toHaveBeenCalledTimes(1));
    vi.unstubAllGlobals();
  });
});
