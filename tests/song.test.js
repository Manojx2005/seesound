import { describe, expect, test, vi } from 'vitest';
import { songGenreInfo } from '../src/song/genres.js';
import { fetchLyrics, lineIndexAt, parseLrc, plainLines } from '../src/song/lyrics.js';
import { encodeWav } from '../src/song/wav.js';

describe('encodeWav', () => {
  test('writes a valid 16-bit mono header and clamps samples', () => {
    const bytes = encodeWav(new Float32Array([0, 1, -1, 2]), 22050);
    const view = new DataView(bytes.buffer);
    expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('RIFF');
    expect(view.getUint32(24, true)).toBe(22050);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(8);
    expect([0, 1, 2, 3].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767]);
  });
});

describe('parseLrc and lineIndexAt', () => {
  const lrc = '[ar:Someone]\n[00:30.49] 突然のキスや\n[00:39.91]恋のプログラムを\n[01:02][01:30.5] Chorus\n[02:00.000]';

  test('parses timestamps, repeats multi-stamp lines and skips tags', () => {
    const lines = parseLrc(lrc);
    expect(lines.map((l) => l.time)).toEqual([30.49, 39.91, 62, 90.5, 120]);
    expect(lines[0].text).toBe('突然のキスや');
    expect(lines[2].text).toBe('Chorus');
    expect(lines[4].text).toBe('');
    expect(parseLrc(null)).toEqual([]);
  });

  test('finds the current line', () => {
    const lines = parseLrc(lrc);
    expect(lineIndexAt(lines, 10)).toBe(-1);
    expect(lineIndexAt(lines, 30.49)).toBe(0);
    expect(lineIndexAt(lines, 65)).toBe(2);
    expect(lineIndexAt(lines, 999)).toBe(4);
    expect(lineIndexAt([], 5)).toBe(-1);
  });

  test('plainLines splits untimed lyrics', () => {
    expect(plainLines('a\n\n b ')).toEqual([{ time: null, text: 'a' }, { time: null, text: 'b' }]);
    expect(plainLines(undefined)).toEqual([]);
  });
});

describe('fetchLyrics', () => {
  const song = { artist: 'Mariya Takeuchi', title: 'Plastic Love', album: 'Variety', durationMs: 293400 };

  test('uses the exact match with album and duration', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ syncedLyrics: '[00:01.00] hi', plainLyrics: 'hi', instrumental: false }) }));
    const lyrics = await fetchLyrics(song, fetchImpl);
    expect(fetchImpl.mock.calls[0][0]).toContain('/get?artist_name=Mariya+Takeuchi&track_name=Plastic+Love&album_name=Variety&duration=293');
    expect(lyrics).toEqual({ synced: [{ time: 1, text: 'hi' }], plain: [{ time: null, text: 'hi' }], instrumental: false });
  });

  test('falls back to search, preferring synced results', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ plainLyrics: 'x' }, { syncedLyrics: '[00:02.00] y' }] });
    const lyrics = await fetchLyrics({ artist: 'A', title: 'B' }, fetchImpl);
    expect(fetchImpl.mock.calls[1][0]).toContain('/search?q=A+B');
    expect(lyrics.synced[0]).toEqual({ time: 2, text: 'y' });
  });

  test('returns null when nothing is found', async () => {
    const notFound = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: false });
    expect(await fetchLyrics({ artist: 'A', title: 'B' }, notFound)).toBeNull();
    const empty = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, json: async () => [] });
    expect(await fetchLyrics({ artist: 'A', title: 'B' }, empty)).toBeNull();
  });
});

describe('songGenreInfo', () => {
  test('maps store genres to families and spots Japanese music', () => {
    expect(songGenreInfo(['J-Pop'])).toMatchObject({ label: 'J-Pop', family: { id: 'pop' }, isJapanese: true });
    expect(songGenreInfo(['Anime'])).toMatchObject({ isJapanese: true, family: { id: 'pop' } });
    expect(songGenreInfo(['Enka'])).toMatchObject({ isJapanese: true, family: { id: 'vocal' } });
    expect(songGenreInfo(['Hip-Hop/Rap'])).toMatchObject({ family: { id: 'urban' }, isJapanese: false });
    expect(songGenreInfo(['Alternative'])).toMatchObject({ family: { id: 'rock' } });
    expect(songGenreInfo(['Dance', 'Electronic'])).toMatchObject({ label: 'Dance', family: { id: 'electronic' } });
    expect(songGenreInfo(['Spoken Word'])).toMatchObject({ family: null, isJapanese: false });
    expect(songGenreInfo([])).toBeNull();
    expect(songGenreInfo(undefined)).toBeNull();
  });
});
