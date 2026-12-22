// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibraryPanel } from '../src/components/LibraryPanel.jsx';
import { POSTER_STYLES } from '../src/poster/drawArt.js';
import { drawPoster, fitTitle, posterFile, wrapText } from '../src/poster/drawPoster.js';
import { loudnessCurve, mainChords, posterSong, spreadChords } from '../src/poster/posterSong.js';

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
    expect(screen.getByRole('button', { name: 'Hills' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Record' }));
    expect(screen.getByRole('button', { name: 'Record' }).getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem('seesound.posters'))).toEqual({ a: 'rings' });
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
