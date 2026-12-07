import { describe, expect, test, vi } from 'vitest';
import { identifySamples, lookupItunes, namesMatch, normalizeName } from '../src/song/api.js';
import { SONG_ID, confirmsCandidate, hasSongEnded, nextIdentifyAt, songPosition } from '../src/song/schedule.js';

const match = (overrides = {}) => ({
  identifiedAt: 100000, clipStartedAt: 88000, song: { timecode: 60, durationMs: 200000, ...overrides },
});

describe('songPosition', () => {
  test('advances from the matched timecode', () => {
    expect(songPosition(match(), 88000)).toBe(60);
    expect(songPosition(match(), 98000)).toBe(70);
    expect(songPosition(match({ timecode: null }), 98000)).toBeNull();
    expect(songPosition(null, 0)).toBeNull();
    expect(songPosition({ ...match(), getPosition: () => 12.5 }, 0)).toBe(12.5);
  });
});

describe('nextIdentifyAt', () => {
  const base = { enabled: true, isBlocked: false, status: 'idle', lastAttemptAt: null, noMatchStreak: 0, match: null };

  test('never while off, blocked or already identifying; immediately the first time', () => {
    expect(nextIdentifyAt({ ...base, enabled: false })).toBeNull();
    expect(nextIdentifyAt({ ...base, isBlocked: true })).toBeNull();
    expect(nextIdentifyAt({ ...base, status: 'identifying', lastAttemptAt: 5 })).toBeNull();
    expect(nextIdentifyAt(base)).toBe(0);
  });

  test('retries no-matches quickly, then slowly', () => {
    expect(nextIdentifyAt({ ...base, status: 'no-match', lastAttemptAt: 1000, noMatchStreak: 1 })).toBe(1000 + SONG_ID.retryNoMatchMs);
    expect(nextIdentifyAt({ ...base, status: 'no-match', lastAttemptAt: 1000, noMatchStreak: 3 })).toBe(1000 + SONG_ID.slowRetryMs);
    expect(nextIdentifyAt({ ...base, status: 'error', lastAttemptAt: 1000 })).toBe(1000 + SONG_ID.slowRetryMs);
  });

  test('after a match, re-identifies when the song should end (or at the recheck time)', () => {
    // 200 s song, clip started at 60 s → ends 140 s after clipStartedAt, plus grace
    const ends = 88000 + (200 - 60 + SONG_ID.endGraceSeconds) * 1000;
    expect(nextIdentifyAt({ ...base, status: 'match', lastAttemptAt: 88000, match: match() })).toBe(Math.min(ends, 100000 + SONG_ID.recheckMs));
    expect(nextIdentifyAt({ ...base, status: 'match', lastAttemptAt: 88000, match: match({ durationMs: 600000 }) })).toBe(100000 + SONG_ID.recheckMs);
    expect(nextIdentifyAt({ ...base, status: 'match', lastAttemptAt: 88000, match: match({ durationMs: null }) })).toBe(100000 + SONG_ID.recheckMs);
  });
});

describe('identifySamples', () => {
  test('posts a WAV to our route and returns its JSON', async () => {
    const fetchImpl = vi.fn(async () => ({ json: async () => ({ status: 'no-match' }) }));
    expect(await identifySamples(new Float32Array(10), 16000, fetchImpl)).toEqual({ status: 'no-match' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('/api/identify');
    expect(init.headers['Content-Type']).toBe('audio/wav');
    expect(init.body).toBeInstanceOf(Uint8Array);
  });

  test('explains being offline or a broken reply', async () => {
    expect((await identifySamples(new Float32Array(1), 16000, async () => { throw new Error('x'); })).error.code).toBe('offline');
    const broken = await identifySamples(new Float32Array(1), 16000, async () => ({ status: 500, json: async () => { throw new Error('bad'); } }));
    expect(broken.error.message).toMatch(/HTTP 500/);
  });
});

describe('name matching', () => {
  test('ignores case, punctuation and bracketed extras', () => {
    expect(normalizeName('Plastic Love (feat. X) [Remix]!')).toBe('plastic love');
    expect(namesMatch('YOASOBI', 'yoasobi')).toBe(true);
    expect(namesMatch('アイドル', 'アイドル (Idol)')).toBe(true);
    expect(namesMatch('Test Artist', 'Totally Different')).toBe(false);
    expect(namesMatch('', 'x')).toBe(false);
  });
});

describe('lookupItunes', () => {
  test('rejects results whose artist or title do not match', async () => {
    const fetchImpl = async () => ({ ok: true, json: async () => ({ results: [{ artistName: 'Random DJ', trackName: 'Techno Loop Anthem', artworkUrl100: 'https://x/100x100bb.jpg', primaryGenreName: 'Techno' }] }) });
    expect(await lookupItunes({ artist: 'Test Artist', title: 'Techno Loop' }, fetchImpl)).toEqual({ artwork: null, genres: [] });
  });

  test('returns large artwork and the genre', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ results: [
      { artistName: 'Someone Else', trackName: 'B', artworkUrl100: 'https://wrong/100x100bb.jpg', primaryGenreName: 'Techno' },
      { artistName: 'Mariya Takeuchi', trackName: 'Plastic Love (2021 Remaster)', artworkUrl100: 'https://a/100x100bb.jpg', primaryGenreName: 'J-Pop' },
    ] }) }));
    expect(await lookupItunes({ artist: 'Mariya Takeuchi', title: 'Plastic Love' }, fetchImpl)).toEqual({ artwork: 'https://a/600x600bb.jpg', genres: ['J-Pop'] });
  });

  test('copes with no results, HTTP errors and network failures', async () => {
    const empty = { artwork: null, genres: [] };
    expect(await lookupItunes({ artist: 'A', title: 'B' }, async () => ({ ok: true, json: async () => ({ results: [] }) }))).toEqual(empty);
    expect(await lookupItunes({ artist: 'A', title: 'B' }, async () => ({ ok: false }))).toEqual(empty);
    expect(await lookupItunes({ artist: 'A', title: 'B' }, async () => { throw new Error('x'); })).toEqual(empty);
  });
});

describe('confirmsCandidate', () => {
  const at = (title, timecode, clipStartedAt, artist = 'Artist') => ({ song: { title, artist, timecode }, clipStartedAt });

  test('confirms the same song whose timecode advanced with real time', () => {
    expect(confirmsCandidate(at('Plastic Love', 28, 0), at('plastic love', 39, 10000, 'ARTIST'))).toBe(true);
    expect(confirmsCandidate(at('A', null, 0), at('A', null, 10000))).toBe(true);
  });

  test('rejects a different song or a timecode that does not line up', () => {
    expect(confirmsCandidate(at('A', 28, 0), at('B', 38, 10000))).toBe(false);
    expect(confirmsCandidate(at('A', 28, 0), at('A', 90, 10000))).toBe(false);
    expect(confirmsCandidate(null, at('A', 1, 0))).toBe(false);
  });

  test('schedules the check shortly after a candidate', () => {
    const state = { enabled: true, isBlocked: false, status: 'candidate', lastAttemptAt: 1, noMatchStreak: 0, match: null, candidate: { identifiedAt: 5000 } };
    expect(nextIdentifyAt(state)).toBe(5000 + SONG_ID.verifyDelayMs);
    expect(nextIdentifyAt({ ...state, noMatchStreak: SONG_ID.maxQuickRetries })).toBe(5000 + SONG_ID.slowRetryMs);
  });
});

describe('hasSongEnded', () => {
  test('is true only after the known length (plus grace) has passed', () => {
    const m = { clipStartedAt: 0, song: { timecode: 190, durationMs: 200000 } };
    expect(hasSongEnded(m, 10000)).toBe(false);
    expect(hasSongEnded(m, (10 + SONG_ID.endGraceSeconds + 1) * 1000)).toBe(true);
    expect(hasSongEnded({ clipStartedAt: 0, song: { timecode: 10, durationMs: null } }, 1e9)).toBe(false);
    expect(hasSongEnded(null, 0)).toBe(false);
  });
});
