// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drawClipFrame } from '../src/ar/recording/clipFrame.js';
import { createSharpness } from '../src/ar/vision/sharpness.js';
import { HISTORY, createSongGrowth } from '../src/ar/vision/songGrowth.js';
import { useSongFlower } from '../src/ar/vision/useSongFlower.js';
import { flowerColours, flowerOf, flowerShape } from '../src/garden/flower.js';
import { Garden } from '../src/garden/Garden.jsx';
import { MAX_FLOWERS, plant, readGarden, uproot } from '../src/garden/gardenStore.js';
import { SEESOUND } from '../src/harmony/colors.js';
import { initialHarmony } from '../src/harmony/state.js';

const listener = vi.hoisted(() => ({ current: null }));
vi.mock('../src/ar/useHarmonyListener.js', () => ({ useHarmonyListener: () => listener.current }));
const { default: ArView } = await import('../src/ar/ArView.jsx');

const C = { root: 0, quality: 'major' };
const G = { root: 7, quality: 'major' };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const rootAt = (growth, beat) => [...growth.history.slice((beat % HISTORY) * 4, (beat % HISTORY) * 4 + 3)];
/** n chords, `gap` seconds apart. */
const changes = (n, gap = 4, from = 1) => Array.from({ length: n }, (_, i) => ({ id: from + i, time: i * gap, root: [0, 7, 0, 5][i % 4], quality: 'major', label: 'C' }));
const heardFor = (n, gap) => ({ ...initialHarmony, changes: changes(n, gap) });

beforeEach(() => { HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve()); });
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); });

describe('song growth', () => {
  const run = (growth, from, to, isPlaying = true) => {
    const counts = [];
    for (let now = from; now <= to; now += 16) counts.push(growth.step(now, isPlaying));
    return counts;
  };

  it('counts on without a jump or a step back, whatever beats are heard', () => {
    const growth = createSongGrowth();
    growth.hear(C, null);
    const counts = [];
    for (let i = 0; i < 40; i += 1) {
      growth.beat(i * 500 + (i % 3) * 170 - 120, i % 5 ? 120 : 87, i * 500);
      counts.push(...run(growth, i * 500, i * 500 + 484));
    }
    const steps = counts.slice(1).map((v, i) => v - counts[i]);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps)).toBeLessThan(0.06); // 16 ms at 120 bpm is 0.032
  });

  it('settles so that whole numbers land on the beats', () => {
    const growth = createSongGrowth();
    let now = 0;
    for (let i = 1; i <= 30; i += 1) {
      growth.beat(i * 500 + 130, 120, now);
      run(growth, now, i * 500 + 130);
      now = i * 500 + 130;
    }
    const count = growth.step(now, true);
    expect(Math.abs(count - Math.round(count))).toBeLessThan(0.08);
  });

  it('holds still while the music pauses, and keeps each beat in the colour it was born with', () => {
    const growth = createSongGrowth();
    growth.hear(C, null);
    run(growth, 0, 4000);
    const held = run(growth, 4000, 9000, false);
    expect(held.at(-1) - held.at(-100)).toBe(0);
    growth.hear(G, null);
    run(growth, 9000, 12_000);
    expect(rootAt(growth, 1)).toEqual(rgb(SEESOUND[0]));
    expect(rootAt(growth, Math.floor(growth.count))).toEqual(rgb(SEESOUND[7]));
    growth.reset();
    expect(growth.count).toBe(0);
  });
});

describe('sharpness', () => {
  const feed = (pace, msFor, seconds) => {
    let size = pace(0);
    const sides = [size.maxSide];
    for (let t = 0; t < seconds * 1000;) {
      const ms = msFor(size);
      t += ms;
      size = pace(ms);
      if (size.maxSide !== sides.at(-1)) sides.push(size.maxSide);
    }
    return { ...size, sides };
  };
  const make = () => createSharpness({ start: 800, top: 1280 });

  it('gets sharper while frames come easily, and a few slow frames do not matter', () => {
    expect(feed(make(), () => 16.7, 10)).toMatchObject({ maxSide: 1280, frameMs: 15 });
    let i = 0;
    expect(feed(make(), () => { i += 1; return i % 30 ? 16.7 : 50; }, 15).maxSide).toBe(1280);
  });

  it('never draws more than the screen can show', () => {
    expect(feed(createSharpness({ start: 1280, top: 2560, screen: 1600 }), () => 16.7, 20).maxSide).toBe(1680);
    expect(createSharpness({ start: 1280, top: 2560, screen: 667 })(0).maxSide).toBe(800);
  });

  it('settles on the sharpest size that stays smooth, and seldom tries again', () => {
    const { maxSide, sides } = feed(make(), ({ maxSide: side }) => (side > 960 ? 33 : 16.7), 60);
    expect(maxSide).toBe(960);
    expect(sides.length).toBeLessThan(8);
  });

  it('draws 30 times a second when even the smallest size is too much', () => {
    expect(feed(make(), ({ frameMs }) => (frameMs === 15 ? 40 : 33), 20)).toMatchObject({ maxSide: 800, frameMs: 32 });
  });
});

describe('flower', () => {
  it('takes its colours from the notes the song spends most time on', () => {
    expect(flowerColours([{ root: 0, length: 2 }, { root: 7, length: 9 }, { root: 0, length: 3 }, { root: 5, length: 0.1 }])).toEqual([7, 0]);
    expect(flowerColours([{ root: 2, length: 9 }])).toEqual([2, 9]); // one chord only: its fifth
  });

  it('is always the same for one song, and differs between songs', () => {
    const heard = (id, quality) => flowerOf({ id, addedAt: 1, stripe: [{ root: 9, quality, length: 8 }, { root: 5, quality: 'major', length: 4 }] });
    const kind = ({ petals, point, seed }) => `${petals}/${point}/${seed}`;
    expect(kind(heard('monday', 'minor'))).toBe(kind(heard('friday', 'minor')));
    expect(kind(heard('monday', 'major'))).not.toBe(kind(heard('monday', 'minor')));
    expect(kind(flowerOf({ id: 'a', addedAt: 1, stripe: [{ root: 0, length: 4 }] }, 'Song'))).toBe(kind(flowerShape('Song')));
    expect(flowerShape('flower-1')).toEqual(flowerShape('flower-1'));
    const kinds = new Set(Array.from({ length: 60 }, (_, i) => { const { petals, point } = flowerShape(`flower-17979362${i}-1`); return `${petals}/${point}`; }));
    expect(kinds.size).toBeGreaterThan(10);
  });
});

describe('garden', () => {
  const flower = (id) => flowerOf({ id, addedAt: 1000, stripe: [{ root: 0, length: 4 }] }, 'Song');

  it('keeps flowers newest first, one for each song, and ignores what is not one', () => {
    plant(flower('a'));
    plant(flower('b'));
    expect(plant({ ...flower('a'), name: 'Again' }).map(({ id }) => id)).toEqual(['a', 'b']);
    expect(uproot('a').map(({ id }) => id)).toEqual(['b']);
    localStorage.setItem('seesound.garden', JSON.stringify([flower('c'), { id: 'x' }, null, { ...flower('d'), heart: 40 }]));
    expect(readGarden().map(({ id }) => id)).toEqual(['c']);
    localStorage.setItem('seesound.garden', 'nonsense');
    expect(readGarden()).toEqual([]);
    localStorage.setItem('seesound.garden', JSON.stringify(Array.from({ length: MAX_FLOWERS }, (_, i) => flower(`f${i}`))));
    expect(plant(flower('new'))).toHaveLength(MAX_FLOWERS);
  });

  it('says so when nothing could be saved', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(plant(flower('a'))).toBeNull();
    vi.restoreAllMocks();
  });

  it('asks before a flower is taken out', () => {
    plant(flower('a'));
    render(<Garden onGrow={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Song' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.getByRole('alert').textContent).toMatch(/out of your garden/);
    expect(readGarden()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(readGarden()).toHaveLength(0);
    expect(screen.getByText(/its flower will grow here/)).toBeTruthy();
  });
});

describe('useSongFlower', () => {
  const start = (props) => renderHook((p) => useSongFlower(p), { initialProps: { melody: null, isOn: true, ...props } });

  it('has a flower only once a song has been heard for a while', () => {
    const { result, rerender } = start({ harmony: heardFor(5, 2) });
    expect(result.current.flower).toBeNull();
    rerender({ harmony: heardFor(8, 4), melody: null, isOn: true });
    expect(result.current.flower).toMatchObject({ heart: 0, edge: 7 });
    rerender({ harmony: heardFor(8, 4), melody: null, isOn: true, title: 'Song' }); // a file: the flower that grows is the one that is kept
    expect(result.current.flower).toMatchObject({ name: 'Song', ...result.current.shape });
  });

  it('keeps the flower after the song, and starts a new one with the next', () => {
    const harmony = heardFor(8, 4);
    const { result, rerender } = start({ harmony });
    const { id } = result.current.flower;
    rerender({ harmony, melody: null, isOn: false });
    expect(result.current.flower.id).toBe(id);
    rerender({ harmony, melody: null, isOn: true });
    expect(result.current.flower).toBeNull();
  });

  it('starts again when another source is chosen', () => {
    const { result, rerender } = start({ harmony: heardFor(8, 4) });
    rerender({ harmony: initialHarmony, melody: null, isOn: true });
    expect(result.current.flower).toBeNull();
  });
});

describe('the camera with a look that grows', () => {
  const listening = (overrides = {}) => ({
    session: { status: 'listening', source: 'microphone', error: null }, harmony: heardFor(8, 4), isMusic: true, melody: null,
    startMicrophone: vi.fn(), startDemo: vi.fn(), startSong: vi.fn(), pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), getStats: vi.fn(() => ({})), ...overrides,
  });

  it('is Bloom at first, with no stage light even for a band, and remembers the ribbon chosen before', () => {
    localStorage.setItem('seesound.ar.target', 'band');
    listener.current = listening();
    render(<ArView />);
    expect(document.querySelector('.fx-canvas').dataset.look).toBe('bloom');
    expect(document.querySelector('.ar-light')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ribbons' }));
    expect(document.querySelector('.ar-light')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kaleido' }));
    fireEvent.click(screen.getByRole('button', { name: 'World' }));
    expect(screen.queryByRole('group', { name: 'Ribbon style' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ribbons' }));
    expect(localStorage.getItem('seesound.ar.effect')).toBe('kaleido');
  });

  it('opens the flower when the song is over, not at a short pause, and keeps it under its name', () => {
    vi.useFakeTimers();
    listener.current = listening();
    const { rerender } = render(<ArView />);
    const quiet = { ...listener.current, session: { status: 'silent', source: 'microphone', error: null }, isMusic: false };
    listener.current = quiet;
    rerender(<ArView />);
    act(() => { vi.advanceTimersByTime(1600); });
    act(() => { vi.advanceTimersByTime(6000); });
    expect(screen.queryByRole('region', { name: 'This song has bloomed' })).toBeNull();
    act(() => { vi.advanceTimersByTime(2500); });
    expect(screen.getByRole('region', { name: 'This song has bloomed' })).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Song name' }), { target: { value: 'Evening Train' } });
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.getByRole('region', { name: 'My garden' })).toBeTruthy();
    expect(readGarden()[0]).toMatchObject({ name: 'Evening Train', heart: 0, edge: 7 });
  });

  it('shows the flower when the person stops, after letting go of the microphone', () => {
    listener.current = listening();
    render(<ArView />);
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(listener.current.stop).toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'This song has bloomed' })).toBeTruthy();
  });

  it('offers no flower for a song that has only begun', () => {
    listener.current = listening({ harmony: heardFor(2, 2) });
    render(<ArView />);
    expect(screen.getByRole('button', { name: 'This song’s flower' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(screen.queryByRole('region', { name: 'This song has bloomed' })).toBeNull();
  });
});

describe('recording World', () => {
  it('draws the place first and the camera on top, in its small window', () => {
    const order = [];
    const light = { id: 'light' };
    const video = { videoWidth: 1280, videoHeight: 720, getBoundingClientRect: () => ({ left: 280, top: 400, width: 86, height: 186 }) };
    const ctx = new Proxy({ canvas: { width: 390, height: 844 }, drawImage: (picture) => order.push(picture === light ? 'light' : 'camera') },
      { get: (target, key) => target[key] ?? vi.fn(), set: () => true });
    const scene = { view: { width: 390, height: 844 }, video, isMirrored: false, light, root: null, chord: null, color: null };
    drawClipFrame(ctx, scene);
    drawClipFrame(ctx, { ...scene, isWindow: true });
    expect(order).toEqual(['camera', 'light', 'light', 'camera']);
  });
});
