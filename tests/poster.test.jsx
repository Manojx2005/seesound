// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibraryPanel } from '../src/components/LibraryPanel.jsx';
import { POSTER_STYLES, defaultStyle, drawArt, planOf } from '../src/poster/drawArt.js';
import { drawPoster, fitTitle, posterFile, wrapText } from '../src/poster/drawPoster.js';
import { loudnessCurve, mainChords, posterSong, spreadChords } from '../src/poster/posterSong.js';
import { CoverArt } from '../src/poster/PosterSheet.jsx';
import { partsOf } from '../src/poster/kit.js';
import { fillPlaces } from '../src/poster/styles/blocks.js';
import { panesOf } from '../src/poster/styles/glass.js';
import { contours } from '../src/poster/styles/map.js';
import { usePosterStyles } from '../src/poster/usePosterStyles.js';

const chord = (root, quality = 'major', length = 2) => ({ root, quality, length });
const song = { id: 'a', title: '夜の歌', artist: 'Aki', durationS: 60, chordCount: 5, keyLabel: 'A minor', loudness: [0, 1], stripe: [chord(9, 'minor'), chord(9, 'minor'), chord(5), chord(0), chord(7)] };

/** A canvas context that remembers what was written on it. */
function fakeContext(canvas) {
  const words = [];
  const target = { canvas, words, measureText: (text) => ({ width: text.length * (parseInt(target.font.match(/(\d+)px/)[1], 10)) }), fillText: (text) => words.push(text) };
  return new Proxy(target, { get: (t, name) => t[name] ?? (() => ({ addColorStop() {} })), set: (t, name, value) => { t[name] = value; return true; } });
}

describe('posterSong', () => {
  it('measures loudness against the loudest part, and survives silence', () => {
    const samples = Float32Array.from({ length: 400 }, (_, i) => (i < 200 ? 0.1 : 0.4) * (i % 2 ? 1 : -1));
    expect(loudnessCurve(samples, 4)).toEqual([0.25, 0.25, 1, 1]);
    expect(loudnessCurve(new Float32Array(100), 2)).toEqual([0, 0]);
  });

  it('joins repeated chords and knows the key, the places and the loudness', () => {
    const data = posterSong(song);
    expect(data.chords.map(({ name }) => name)).toEqual(['Am', 'F', 'C', 'G']);
    expect(data.chords[0]).toMatchObject({ from: 0, to: 0.4 });
    expect(data).toMatchObject({ isMinor: true, tonic: 9 });
    expect(data.loud(0.5)).toBeCloseTo(0.5);
  });

  it('works for songs saved before keys and loudness were', () => {
    const data = posterSong({ title: 'x', stripe: [chord(2)], keyLabel: null, loudness: null });
    expect(data).toMatchObject({ isMinor: false, tonic: 2, artist: '' });
    expect(data.loud(0.3)).toBe(0.5);
  });

  it('spreads chords over the whole song and ranks them by time', () => {
    const { chords } = posterSong({ title: 'x', stripe: Array.from({ length: 100 }, (_, i) => chord(i % 7, 'major', i === 3 ? 90 : 1)) });
    const spread = spreadChords(chords, 12);
    expect(spread.length).toBeLessThanOrEqual(12);
    spread.slice(1).forEach(({ name }, i) => expect(name).not.toBe(spread[i].name));
    expect(mainChords(chords, 2)[0].root).toBe(3);
  });
});

describe('poster words', () => {
  const measure = (text) => text.length * 10;
  it('keeps words whole, also in Japanese, and never starts a line with punctuation', () => {
    expect(wrapText('Hello big world', 100, measure)).toEqual(['Hello big', 'world']);
    expect(wrapText('夜、そして朝', 40, measure)).toEqual(['夜、', 'そして朝']);
    expect(wrapText("Don't stop (me) now", 110, measure)).toEqual(["Don't stop", '(me) now']);
  });

  it('shrinks a long title, and cuts one that can never fit', () => {
    const ctx = fakeContext({});
    expect(fitTitle(ctx, 'Short', 700)).toEqual({ size: 104, lines: ['Short'] });
    expect(fitTitle(ctx, 'A rather longer title', 700).size).toBeLessThan(104);
    const cut = fitTitle(ctx, 'word '.repeat(60), 700);
    expect(cut.lines).toHaveLength(2);
    expect(cut.lines[1].endsWith('…')).toBe(true);
  });

  it.each(POSTER_STYLES)('writes the title, the artist and SeeSound on %s', (style) => {
    const ctx = fakeContext({ width: 800, height: 1200 });
    drawPoster({ width: 800, height: 1200, getContext: () => ctx }, style, posterSong(song));
    expect(ctx.words).toEqual(expect.arrayContaining(['夜の歌', 'Aki', 'SeeSound']));
  });
});

/** Everything a style tells the canvas to do, as one text. */
function drawingOf(style, data, change = {}) {
  const steps = [];
  const target = { measureText: () => ({ width: 10 }) };
  const ctx = new Proxy(target, {
    get: (t, name) => t[name] ?? ((...args) => { steps.push(`${String(name)}(${args.filter((arg) => typeof arg !== 'object')})`); return { addColorStop: (...stop) => steps.push(`stop(${stop})`) }; }),
    set: (t, name, value) => { if (typeof value !== 'object') steps.push(`${String(name)}=${value}`); return true; },
  });
  drawArt(ctx, style, { ...data, ...change });
  return steps.join('\n');
}

describe('variety', () => {
  const ids = Array.from({ length: 24 }, (_, i) => `heard-${1766380000000 + i}`);

  it.each(POSTER_STYLES)('%s: one song always looks the same, and songs with the same chords differ', (style) => {
    const looks = ids.slice(0, 8).map((id) => drawingOf(style, posterSong({ ...song, id })));
    expect(new Set(looks).size).toBe(looks.length);
    expect(drawingOf(style, posterSong({ ...song, id: ids[0] }))).toBe(looks[0]);
    expect(looks.join()).not.toMatch(/NaN|undefined|Infinity/);
  });

  it.each(POSTER_STYLES)('%s: a new name changes nothing in the picture', (style) => {
    expect(drawingOf(style, posterSong({ ...song, title: 'Another', artist: 'B' }))).toBe(drawingOf(style, posterSong(song)));
  });

  it.each(POSTER_STYLES)('%s: draws a single chord, and more chords than it has places', (style) => {
    [[chord(2)], Array.from({ length: 300 }, (_, i) => chord((i * 5) % 12, i % 3 ? 'major' : 'minor'))].forEach((stripe) => {
      expect(drawingOf(style, posterSong({ id: 'x', title: 'x', stripe }))).not.toMatch(/NaN|undefined|Infinity/);
    });
  });

  it.each(POSTER_STYLES)('%s: chance never looks at the music, so a growing song keeps its composition', (style) => {
    const data = new Proxy({ id: 'live', version: 0 }, { get: (t, name) => { if (!(name in t)) throw new Error(`read ${String(name)}`); return t[name]; } });
    expect(planOf(style, data)).toEqual(planOf(style, posterSong({ ...song, id: 'live', keyLabel: 'C major' })));
  });

  it.each(POSTER_STYLES)('%s: shuffling always shows another composition', (style) => {
    const plans = Array.from({ length: 6 }, (_, version) => JSON.stringify(planOf(style, { id: 'a', version })));
    expect(new Set(plans).size).toBe(6);
  });

  it('gives songs without a choice many different styles, each its own', () => {
    expect(new Set(ids.map(defaultStyle)).size).toBeGreaterThan(6);
    expect(ids.map(defaultStyle)).toEqual(ids.map(defaultStyle));
  });

  it('shows more than one chord of a loop that repeats in step with the parts', () => {
    const { chords, loud } = posterSong({ title: 'x', stripe: Array.from({ length: 72 }, (_, i) => chord([9, 5, 0, 7, 9, 5, 7, 4][i % 8])) });
    expect(new Set(partsOf({ chords, loud }, 9).map(({ name }) => name)).size).toBeGreaterThan(2);
  });

  it('keeps the columns of the chart while a song grows', () => {
    const columnsAt = (count) => {
      const stripe = Array.from({ length: count }, (_, i) => chord((i * 5) % 12));
      const lefts = drawingOf('blocks', posterSong({ id: 'wall-1', title: 'x', stripe }), { version: WALL }).match(/^rect\([^,]+/gm);
      return new Set(lefts).size;
    };
    const WALL = [0, 1, 2, 3, 4].find((version) => planOf('blocks', { id: 'wall-1', version }).look === 'wall');
    expect(columnsAt(10)).toBeGreaterThanOrEqual(7);
    expect([columnsAt(41), columnsAt(65), columnsAt(130)]).toEqual([columnsAt(10), columnsAt(10), columnsAt(10)]);
  });

  it('lays every chord into the chart, longer ones over more places', () => {
    const { chords } = posterSong(song);
    const places = fillPlaces(chords, 4, 3);
    expect(places).toHaveLength(12);
    expect(places.filter(({ isFirst }) => isFirst).map((place) => place.chord.name)).toEqual(['Am', 'F', 'C', 'G']);
    expect(places.filter((place) => place.chord.name === 'Am').length).toBeGreaterThan(places.filter((place) => place.chord.name === 'G').length);
  });

  it('cuts panes at the middle between points, and finds lines of equal height', () => {
    expect(panesOf([[25, 50], [75, 50]], [0, 0, 100, 100])[0].map(([x]) => x).sort((a, b) => a - b)).toEqual([0, 0, 50, 50]);
    expect([...contours(new Float32Array([0, 1, 0, 1]), 2, 0.5).get(1)]).toEqual([[0.5, 0, 0.5, 1]]);
  });
});

describe('the choice for each song', () => {
  const read = () => JSON.parse(localStorage.getItem('seesound.posters'));
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it('reads choices saved before versions, and drops what it does not know', () => {
    localStorage.setItem('seesound.posters', JSON.stringify({ a: 'rings', b: { style: 'map', version: 3 }, c: 'gone', d: { style: 'map', version: -1 }, e: null, f: 7 }));
    const { result } = renderHook(usePosterStyles);
    expect([result.current.styleOf('a'), result.current.versionOf('a')]).toEqual(['rings', 0]);
    expect([result.current.styleOf('b'), result.current.versionOf('b')]).toEqual(['map', 3]);
    ['c', 'd', 'e', 'f'].forEach((id) => expect([result.current.styleOf(id), result.current.versionOf(id)]).toEqual([defaultStyle(id), 0]));
    act(() => result.current.setStyle('a', 'city', 2));
    expect(read()).toEqual({ a: { style: 'city', version: 2 }, b: { style: 'map', version: 3 } });
  });

  it('survives broken storage', () => {
    localStorage.setItem('seesound.posters', '{nonsense');
    expect(renderHook(usePosterStyles).result.current.styleOf('a')).toBe(defaultStyle('a'));
  });
});

describe('posters in Songs', () => {
  beforeEach(() => {
    localStorage.clear();
    HTMLDialogElement.prototype.showModal ??= function showModal() { this.setAttribute('open', ''); };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function get() { return fakeContext(this); });
    HTMLCanvasElement.prototype.toBlob = (done) => done(new Blob(['png'], { type: 'image/png' }));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); delete navigator.share; delete navigator.canShare; });
  const open = () => {
    render(<LibraryPanel library={{ songs: [song], adding: [], removeSong: vi.fn() }} onOpen={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Poster of 夜の歌' }));
  };

  it('remembers the chosen style as the cover', () => {
    open();
    const pressed = () => screen.getAllByRole('button', { pressed: true });
    expect(pressed()).toHaveLength(1);
    expect(pressed()[0].querySelector('canvas').dataset.style).toBe(defaultStyle('a'));
    fireEvent.click(screen.getByRole('button', { name: 'Record' }));
    expect(screen.getByRole('button', { name: 'Record' }).getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem('seesound.posters'))).toEqual({ a: 'rings' });
  });

  it('shuffles to another version, which stays with the song and its other styles', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Record' }));
    fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }));
    expect(JSON.parse(localStorage.getItem('seesound.posters'))).toEqual({ a: { style: 'rings', version: 2 } });
    fireEvent.click(screen.getByRole('button', { name: 'Town' }));
    expect(JSON.parse(localStorage.getItem('seesound.posters'))).toEqual({ a: { style: 'city', version: 2 } });
  });

  it('draws a cover again for new chords, but not for a new name', () => {
    const { rerender } = render(<CoverArt song={song} style="hills" />);
    const drawn = HTMLCanvasElement.prototype.getContext.mock.calls.length;
    rerender(<CoverArt song={{ ...song, name: 'New', stripe: song.stripe.map((part) => ({ ...part })) }} style="hills" />);
    expect(HTMLCanvasElement.prototype.getContext.mock.calls.length).toBe(drawn);
    rerender(<CoverArt song={{ ...song, stripe: [...song.stripe, chord(4)] }} style="hills" />);
    expect(HTMLCanvasElement.prototype.getContext.mock.calls.length).toBe(drawn + 1);
  });

  it('makes a PNG named after the song, without forbidden characters', async () => {
    expect((await posterFile('hills', posterSong({ ...song, title: 'AC/DC: live?' }))).name).toBe('SeeSound AC DC live.png');
  });

  it('saves everywhere, shares where possible, and says when sharing fails', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    navigator.canShare = () => true;
    navigator.share = vi.fn().mockRejectedValue(new Error('no'));
    open();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    await vi.waitFor(() => expect(click).toHaveBeenCalledOnce());
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Share' })); });
    expect((await screen.findByRole('alert')).textContent).toMatch(/did not work/);
  });
});
