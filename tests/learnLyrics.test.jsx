// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { LearnLyrics } from '../src/learn/LearnLyrics.jsx';
import { parseLyrica } from '../src/song/lyrica.js';
import { localLookup, lyricaPlugin } from '../server/lyricaPlugin.js';
import { execFile } from 'node:child_process';

vi.mock('node:child_process', () => ({ execFile: vi.fn() }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const payload = { status: 'success', data: { source: 'lrclib', timed_lyrics: [
  { text: 'नया गीत', start_time: 5000, end_time: 6400 },
  { text: '青い空', start_time: 1000, end_time: 4000, words: [
    { word: '青い', start: 1000, end: 2300 }, { word: '空', start: 2300, end: 3800 },
  ] },
  { start_time: null, text: 'bad' },
] } };
const segments = [
  { start: 0, end: 2, root: 0, quality: 'major' },
  { start: 2, end: 4, root: 9, quality: 'minor' },
  { start: 4, end: 8, root: 7, quality: 'major' },
];
const song = { artist: '歌手', title: '空' };

it('normalises millisecond timing, plain lyrics and malformed responses', () => {
  expect(parseLyrica(payload).synced.map(l => l.time)).toEqual([1, 5]);
  expect(parseLyrica({ data: { lyrics: 'गीत' } }).plain[0].text).toBe('गीत');
  expect(parseLyrica({ data: { timed_lyrics: [{}] } })).toBeNull();
  expect(parseLyrica(null)).toBeNull();
});

it('moves the current word and chord together and follows seeks, gaps and line boundaries', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(payload)));
  const view = time => <LearnLyrics song={song} time={time} segments={segments} />;
  const { container, rerender } = render(view(2.5));
  await screen.findByText('空');
  const current = () => [...container.querySelectorAll('[aria-current="true"]')].map(el => el.textContent);
  expect(current()).toEqual(['Am', '空']);
  expect(container.textContent).toContain('青い空');
  rerender(view(1.2));
  expect(current()).toEqual(['C', '青い']);
  rerender(view(4.5));
  expect(screen.getByText('♪')).toBeTruthy();
  rerender(view(5));
  expect(current()).toEqual(['G']);
  fireEvent.click(screen.getByRole('button', { name: /later/i }));
  expect(current()).toEqual([]);
  rerender(view(5.6));
  expect(current()).toEqual(['G']);
  fireEvent.click(screen.getByRole('button', { name: /earlier/i }));
  expect(screen.getByText('0.0 s')).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('keeps fallback lyrics and requires a click for unrecognised filenames', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.error()));
  render(<LearnLyrics fileName="歌手 - 空.mp3" time={1} segments={segments} />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button'));
  await screen.findByText(/lyrics unavailable/i);
  cleanup();
  render(<LearnLyrics song={song} fallback={parseLyrica(payload)} time={5} segments={segments} />);
  expect(screen.getByText('नया गीत')).toBeTruthy();
});

it('restricts the server bridge to artist and title', async () => {
  const lookup = vi.fn(async () => payload);
  let handler;
  lyricaPlugin({ lookup }).configureServer({ middlewares: { use: (_, fn) => { handler = fn; } } });
  const res = { setHeader: vi.fn(), end: vi.fn() };
  await handler({ method: 'GET', url: '/?artist=A' }, res);
  expect(res.statusCode).toBe(400);
  await handler({ method: 'GET', url: '/?artist=A&song=B&url=test' }, res);
  expect(lookup).toHaveBeenCalledWith('A', 'B');
  expect(res.end).toHaveBeenLastCalledWith(JSON.stringify(payload));
});

it('passes Unicode metadata on stdin and rejects invalid Python output', async () => {
  const input = vi.fn();
  execFile.mockImplementation((_, args, options, done) => {
    expect(args).not.toContain(song.title);
    expect(options.timeout).toBeGreaterThan(0);
    return { stdin: { on: vi.fn(), end: data => {
      input(JSON.parse(data));
      done(null, input.mock.calls.length === 1 ? JSON.stringify(payload) : 'bad JSON');
    } } };
  });
  expect(await localLookup(song.artist, song.title)).toEqual(payload);
  expect(input).toHaveBeenCalledWith({ artist: song.artist, song: song.title });
  await expect(localLookup('A', 'B')).rejects.toThrow();
});

it('shares in-flight lookups, bounds Python processes and recovers after failure', async () => {
  let reject;
  const pending = new Promise((_, fail) => { reject = fail; });
  const lookup = vi.fn(() => pending);
  let handler;
  lyricaPlugin({ lookup }).configurePreviewServer({ middlewares: { use: (_, fn) => { handler = fn; } } });
  const res = () => ({ setHeader: vi.fn(), end: vi.fn() });
  const request = (song, response) => handler({ method: 'GET', url: '/?artist=A&song=' + song }, response);
  const a = res();
  const busy = res();
  const all = Promise.all([request('a', a), request('a', res()), request('b', res())]);
  await request('c', busy);
  expect(busy.statusCode).toBe(429);
  expect(lookup).toHaveBeenCalledTimes(2);
  reject(new Error('unavailable'));
  await all;
  expect(a.statusCode).toBe(503);
  lookup.mockResolvedValue(payload);
  await request('a', res());
  expect(lookup).toHaveBeenCalledTimes(3);
});

it('does not apply stale lyrics after a track change, or invent timings for plain text', async () => {
  let resolve;
  const first = new Promise(done => { resolve = done; });
  vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(first)
    .mockResolvedValueOnce(Response.json({ data: { lyrics: 'गीत' } })));
  const { rerender } = render(<LearnLyrics song={song} time={2} />);
  rerender(<LearnLyrics song={{ artist: 'A', title: 'B' }} time={2} />);
  await screen.findByText('गीत');
  resolve(Response.json(payload));
  await first;
  expect(screen.queryByText('青い')).toBeNull();
  expect(screen.getByText('गीत').closest('details')).toBeTruthy();
});
