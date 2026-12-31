// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibraryPanel } from '../src/components/LibraryPanel.jsx';
import { FlowerArt } from '../src/garden/FlowerArt.jsx';
import { Garden } from '../src/garden/Garden.jsx';
import { paintFlower } from '../src/garden/flowerPainter.js';
import { LivePoster } from '../src/heard/LivePoster.jsx';
import { hasCover, keepCover, takeCover } from '../src/poster/coverCache.js';
import { drawArt, drawCover } from '../src/poster/drawArt.js';
import { CoverArt } from '../src/poster/PosterSheet.jsx';
import { Artwork } from '../src/ui/Artwork.jsx';
import { whenNear } from '../src/ui/whenNear.js';

vi.mock('../src/poster/drawArt.js', async (original) => ({ ...await original(), drawCover: vi.fn(), drawArt: vi.fn() }));
vi.mock('../src/garden/flowerPainter.js', async (original) => ({ ...await original(), paintFlower: vi.fn(() => 'done') }));

const observers = new Set();
class FakeObserver {
  constructor(tell, options) { Object.assign(this, { tell, options, watched: new Set() }); observers.add(this); }
  observe(element) { this.watched.add(element); }
  unobserve(element) { this.watched.delete(element); }
  disconnect() { this.watched.clear(); observers.delete(this); }
}
const watcherOf = (element) => [...observers].find(({ watched }) => watched.has(element));
const move = (elements, isIntersecting = true) => act(() => {
  elements.forEach((element) => watcherOf(element)?.tell([{ target: element, isIntersecting }]));
});
const placeAt = (element, top) => { element.getBoundingClientRect = () => ({ top, bottom: top + 100 }); return element; };

let frames;
const nextFrame = () => act(() => { const due = [...frames.values()]; frames.clear(); due.forEach((job) => job()); });
let lastId = 0;
const newSong = () => { lastId += 1; return { id: `lazy-${lastId}`, title: `Song ${lastId}`, durationS: 60, chordCount: 2, stripe: [{ root: 9, quality: 'minor', length: 2 }, { root: 5, quality: 'major', length: 2 }] }; };
const waitOf = (container) => container.querySelector('.cover-wait');

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  frames = new Map();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (job) => { id += 1; frames.set(id, job); return id; });
  vi.stubGlobal('cancelAnimationFrame', (key) => frames.delete(key));
  HTMLDialogElement.prototype.showModal ??= function showModal() { this.setAttribute('open', ''); };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ setTransform() {}, drawImage() {}, clearRect() {} }));
  vi.clearAllMocks();
});
afterEach(() => { cleanup(); nextFrame(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('drawing when it comes near', () => {
  const boxes = (...tops) => tops.map((top) => placeAt(document.createElement('i'), top));

  it('draws one in a frame, the ones in sight first, and forgets it then', () => {
    const order = [];
    const [far, near, seen] = boxes(1500, 900, 100);
    [far, near, seen].forEach((box) => whenNear(box, () => { order.push(box); }));
    nextFrame();
    expect(order).toEqual([]);
    move([far, near, seen]);
    nextFrame();
    expect(order).toEqual([seen]);
    nextFrame();
    nextFrame();
    nextFrame();
    expect(order).toEqual([seen, near, far]);
    expect(watcherOf(seen)).toBeUndefined();
  });

  it('leaves out one that has gone again, by scrolling or from the page', () => {
    const draw = vi.fn();
    const [passed, removed] = boxes(0, 0);
    const cancelPassed = whenNear(passed, draw);
    const cancel = whenNear(removed, draw);
    move([passed, removed]);
    move([passed], false);
    cancel();
    nextFrame();
    expect(draw).not.toHaveBeenCalled();
    move([passed]);
    nextFrame();
    expect(draw).toHaveBeenCalledOnce();
    cancelPassed();
  });

  it('asks again while a picture is not ready, and goes on after a broken one', () => {
    const [slow, broken, last] = boxes(0, 0, 0);
    const answers = ['wait', 'wait', 'done'];
    const drawSlow = vi.fn(() => answers.shift());
    const drawLast = vi.fn();
    whenNear(slow, drawSlow);
    whenNear(broken, () => { throw new Error('broken'); });
    whenNear(last, drawLast);
    move([slow, broken, last]);
    [1, 2, 3].forEach(nextFrame);
    expect(drawSlow).toHaveBeenCalledTimes(3);
    expect(nextFrame).toThrow('broken');
    nextFrame();
    expect(drawLast).toHaveBeenCalledOnce();
  });
});

describe('covers in Songs', () => {
  it('shows the first chords until the cover is drawn, in a box that never changes', () => {
    const { container } = render(<CoverArt song={newSong()} style="hills" label="2 chords saved" />);
    const canvas = screen.getByRole('img', { name: '2 chords saved' });
    expect([canvas.width, canvas.height]).toEqual([400, 400]);
    expect(waitOf(container).style.getPropertyValue('--stripe')).toMatch(/^linear-gradient/);
    expect(drawCover).not.toHaveBeenCalled();
    move([canvas]);
    nextFrame();
    expect(drawCover).toHaveBeenCalledOnce();
    expect(waitOf(container).classList.contains('is-over')).toBe(true);
  });

  it('keeps the old picture until a new style is drawn', () => {
    const song = newSong();
    const { container, rerender } = render(<CoverArt song={song} style="hills" />);
    const canvas = container.querySelector('canvas');
    move([canvas]);
    nextFrame();
    rerender(<CoverArt song={song} style="rings" />);
    expect(waitOf(container).classList.contains('is-over')).toBe(true);
    move([canvas]);
    nextFrame();
    expect(drawCover.mock.calls.map(([, style]) => style)).toEqual(['hills', 'rings']);
    expect(waitOf(container).classList.contains('is-over')).toBe(true);
  });

  it('is there at once when Songs opens again, unless it has changed', () => {
    const song = newSong();
    const page = <StrictMode><CoverArt song={song} style="hills" /></StrictMode>;
    const first = render(page);
    move([first.container.querySelector('canvas')]);
    nextFrame();
    first.unmount();
    const again = render(page);
    expect(waitOf(again.container)).toBeNull();
    nextFrame();
    expect(drawCover).toHaveBeenCalledOnce();
    again.unmount();
    expect(waitOf(render(<CoverArt song={song} style="hills" version={1} />).container)).not.toBeNull();
  });

  it('draws none of a long list before it is near', () => {
    const songs = Array.from({ length: 14 }, newSong);
    const { container } = render(<LibraryPanel library={{ songs, adding: [], removeSong: vi.fn() }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show 4 more' }));
    const covers = [...container.querySelectorAll('canvas.cover')];
    expect(covers).toHaveLength(14);
    move(covers.slice(0, 3));
    for (let i = 0; i < 5; i += 1) nextFrame();
    expect(drawCover.mock.calls.map(([canvas]) => canvas)).toEqual(covers.slice(0, 3));
  });

  it('draws at once in a browser that cannot tell what is near', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const { container } = render(<CoverArt song={newSong()} style="hills" />);
    expect(drawCover).toHaveBeenCalledOnce();
    expect(waitOf(container)).toBeNull();
  });

  it('keeps the first covers of a page, and only so many', async () => {
    const canvas = document.createElement('canvas');
    keepCover('old', canvas);
    await Promise.resolve();
    Array.from({ length: 20 }, (_, i) => keepCover(`k${i}`, canvas));
    expect([hasCover('k0'), hasCover('k15'), hasCover('k16'), hasCover('old')]).toEqual([true, true, false, false]);
    expect(takeCover('k0')).toBe(canvas);
    expect(hasCover('k0')).toBe(false);
  });
});

it('draws the poster in the corner of Listen again for a new chord only', () => {
  const current = { ...newSong(), addedAt: 1 };
  const heardNow = (more) => <LivePoster heard={{ current: { ...current, ...more }, rename: vi.fn() }} />;
  const { rerender } = render(heardNow());
  rerender(heardNow());
  rerender(heardNow({ name: 'Mine' }));
  expect(drawArt).toHaveBeenCalledOnce();
  rerender(heardNow({ stripe: [...current.stripe, { root: 0, quality: 'major', length: 2 }] }));
  expect(drawArt).toHaveBeenCalledTimes(2);
});

describe('pictures from the internet', () => {
  const art = (src = 'https://a/1.jpg') => <Artwork src={src} size={64} className="song-art" fallback={<b>none</b>} />;
  const picture = () => document.querySelector('img');

  it('keeps its place, appears once loaded, and starts again for another song', () => {
    const { rerender } = render(art());
    expect(picture().getAttribute('decoding')).toBe('async');
    expect([picture().width, picture().height, picture().alt]).toEqual([64, 64, '']);
    expect(picture().classList.contains('is-ready')).toBe(false);
    fireEvent.load(picture());
    expect(picture().classList.contains('is-ready')).toBe(true);
    rerender(art('https://a/2.jpg'));
    expect(picture().classList.contains('is-ready')).toBe(false);
  });

  it('gives way to the fallback when it cannot be loaded', () => {
    const { container } = render(art());
    fireEvent.error(picture());
    expect(container.innerHTML).toBe('<b>none</b>');
  });

  it('shows one the browser still has at once', () => {
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(600);
    render(art());
    expect(picture().classList.contains('is-ready')).toBe(true);
  });
});

describe('flowers', () => {
  const flower = (id) => ({ id, addedAt: 1, name: id, heart: 0, edge: 7, petals: 5, point: 0.5, seed: 1 });

  it('paints those of the garden as they come near, looking into its own scrolling box', () => {
    localStorage.setItem('seesound.garden', JSON.stringify([flower('a'), flower('b')]));
    const { container } = render(<Garden onGrow={() => {}} onClose={() => {}} />);
    const [a, b] = container.querySelectorAll('.flower-art');
    expect(watcherOf(a).options.root).toBe(container.querySelector('.garden-bed'));
    move([a]);
    nextFrame();
    nextFrame();
    expect(paintFlower).toHaveBeenCalledOnce();
    expect([a, b].map((canvas) => canvas.classList.contains('is-waiting'))).toEqual([false, true]);
  });

  it('paints a flower on its own page at once', () => {
    const { container } = render(<FlowerArt flower={flower('c')} side={300} />);
    expect(paintFlower).toHaveBeenCalledOnce();
    expect(container.querySelector('.is-waiting')).toBeNull();
  });
});

it('fades only for people who did not ask for less motion', () => {
  const fades = /@media \(prefers-reduced-motion: no-preference\) \{\s*\.cover\.cover-wait \{ transition[^}]*\}\s*\.artwork \{ transition[^}]*\}/;
  expect(readFileSync('src/styles/pages.css', 'utf8')).toMatch(fades);
  expect(readFileSync('src/garden/garden.css', 'utf8')).toMatch(/no-preference\) \{ \.garden-bed \.flower-art \{ transition/);
});
