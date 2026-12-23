// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { RecentChords, chordBlocks } from '../src/components/RecentChords.jsx';
import { StartScreen } from '../src/components/StartScreen.jsx';
import { MomentReview } from '../src/components/inspector/MomentReview.jsx';
import { SEESOUND, harmonyColor } from '../src/harmony/colors.js';
import { contrast, chordStyle, inkOn } from '../src/harmony/ink.js';
import { initialHarmony } from '../src/harmony/state.js';
import { createLevelStore } from '../src/hooks/levelStore.js';
import { toLensFrame } from '../src/sound/lensFrame.js';
import { liveDrive } from '../src/visual/PageRibbons.jsx';

afterEach(cleanup);

const READABLE = 4.5; // WCAG AA for normal text

describe('text on chord colours', () => {
  test('is readable on every major and minor chord', () => {
    const colors = SEESOUND.flatMap((_, root) => [harmonyColor(root, 'major'), harmonyColor(root, 'minor')]);
    expect(colors.filter((color) => contrast(color, inkOn(color)) < READABLE)).toEqual([]);
  });

  test('no chord is transparent', () => {
    expect(chordStyle(undefined)['--c']).toBe('transparent');
  });
});

describe('RecentChords', () => {
  const change = (id, time, root = 0) => ({ id, time, root, quality: 'major' });

  test('blocks are as long as the chord lasted, within limits, newest last', () => {
    const blocks = chordBlocks([change(1, 0), change(2, 3), change(3, 3.2), change(4, 40)], 42);
    expect(blocks.map(({ length }) => length)).toEqual([3, 1, 6, 2]);
    expect(chordBlocks(Array.from({ length: 30 }, (_, i) => change(i, i)), 30).at(-1).id).toBe(29);
  });

  test('says what will appear before any chord', () => {
    const { rerender } = render(<RecentChords harmony={initialHarmony} />);
    expect(screen.getByRole('listitem').textContent).toMatch(/Chords appear here/);
    rerender(<RecentChords harmony={{ ...initialHarmony, changes: [change(1, 0), change(2, 2, 7)] }} />);
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['C', 'G']);
  });
});

describe('StartScreen', () => {
  test('offers the microphone, the music on this device, a file, the demo and the camera', () => {
    const onMicrophone = vi.fn();
    const onDevice = vi.fn();
    const onFile = vi.fn();
    const onPhone = vi.fn();
    const { container } = render(<StartScreen model={{ status: 'ready' }} session={{ status: 'idle' }} isReady arHref="/ar.html" onMicrophone={onMicrophone} onDevice={onDevice} onFile={onFile} onPhone={onPhone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open on your phone' }));
    expect(onPhone).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Music on this device' }));
    expect(onDevice).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));
    expect(onMicrophone).toHaveBeenCalledOnce();
    const file = new File(['x'], 'song.mp3', { type: 'audio/mpeg' });
    fireEvent.change(container.querySelector('input[type=file]'), { target: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
    expect(screen.getByRole('button', { name: 'Try a demo' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Camera' }).getAttribute('href')).toBe('/ar.html');
  });
});

describe('liveDrive', () => {
  test('swells with the loudness and never goes dark', () => {
    const store = createLevelStore();
    const drive = liveDrive(store);
    const quiet = drive.current;
    store.set(0.5);
    expect(quiet).toBeGreaterThan(0);
    expect(drive.current).toBeGreaterThan(quiet);
    expect(drive.current).toBeLessThanOrEqual(1);
  });
});

describe('MomentReview', () => {
  test('records a verdict for a main value and counts what is marked', () => {
    const history = [{ clip: 'live', elapsed: 42, frame: toLensFrame(42000, { 'harmony.key': { raw: { tonic: 0, mode: 'major', label: 'C major' }, conf: 0.5 } }) }];
    const store = { snapshot: () => history, subscribe: () => () => {} };
    const onRecord = vi.fn();
    const { rerender } = render(<MomentReview store={store} frozen={history} verdicts={[]} onRecord={onRecord} />);
    expect(screen.getByRole('heading', { name: 'Moment at 42.0 s' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Key — Wrong$/ }));
    const [entry] = onRecord.mock.calls[0];
    expect(entry).toMatchObject({ param: 'harmony.key', verdict: 'wrong', t: 42 });
    rerender(<MomentReview store={store} frozen={history} verdicts={[entry]} onRecord={onRecord} />);
    expect(screen.getByText('1 of 6 marked')).toBeTruthy();
  });
});
