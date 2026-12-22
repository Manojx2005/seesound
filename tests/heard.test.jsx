// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppHeader } from '../src/components/nav/AppHeader.jsx';
import { ColoursSheet } from '../src/components/ColoursSheet.jsx';
import { LibraryPanel } from '../src/components/LibraryPanel.jsx';
import { LivePoster } from '../src/heard/LivePoster.jsx';
import { MAX_HEARD, heardTitle, putHeard, readHeard } from '../src/heard/heardStore.js';
import { addChanges, chartSong, levelCurve, newTake, songBeganAt, takeSong } from '../src/heard/take.js';
import { useHeardSongs } from '../src/heard/useHeardSongs.js';

const changes = (count, from = 1, every = 8) => Array.from({ length: count }, (_, i) => ({ id: from + i, time: (from + i) * every, root: ((from + i) * 5) % 12, quality: 'major' }));
const record = (id, addedAt = 1, more = {}) => ({ id, addedAt, title: null, artist: null, stripe: [{ root: 0, quality: 'major', length: 2 }], keyLabel: null, loudness: null, durationS: 30, ...more });

beforeEach(() => {
  localStorage.clear();
  HTMLDialogElement.prototype.showModal ??= function showModal() { this.setAttribute('open', ''); };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('a song being heard', () => {
  it('collects each chord once, however often the short history is sent', () => {
    const first = addChanges(newTake('a', 1), changes(3), 'C major');
    expect(addChanges(first, changes(3))).toBe(first);
    const second = addChanges(first, changes(40).slice(-38));
    expect(second.chords).toHaveLength(40);
    expect(second.keyLabel).toBe('C major');
  });

  it('is a song from four chords on, each as long as it sounded', () => {
    expect(takeSong(addChanges(newTake('a', 1), changes(3)))).toBeNull();
    const song = takeSong(addChanges(newTake('a', 7), changes(4)), [0.1, 0.4]);
    expect(song).toMatchObject({ id: 'a', addedAt: 7, loudness: [0.25, 1], durationS: 26 });
    expect(song.stripe.map(({ length }) => length)).toEqual([8, 8, 8, 2]);
  });

  it('squeezes long recordings into the same number of points', () => {
    expect(levelCurve([1])).toBeNull();
    expect(levelCurve([0, 0, 0])).toBeNull();
    expect(levelCurve(Array.from({ length: 500 }, (_, i) => i))).toHaveLength(64);
  });

  it('works out when a matched song began', () => {
    const match = { clipStartedAt: 100_000, identifiedAt: 106_000, song: { timecode: 30 } };
    expect(songBeganAt(match)).toBe(70_000);
    expect(songBeganAt({ ...match, song: { timecode: null } })).toBe(100_000); // not known: at the latest when it was recorded
    expect(songBeganAt({ ...match, position: 20 })).toBe(86_000); // the library knows the end of the clip
    expect(songBeganAt({ ...match, position: 2 })).toBe(100_000);
  });

  it('reads a file from its chart', () => {
    const segments = changes(4).map(({ root, quality }, i) => ({ root, quality, start: i * 3, end: i * 3 + 3 }));
    expect(chartSong('f', 1, { segments, key: { label: 'C major' }, loudness: [1, 0] })).toMatchObject({ durationS: 12, keyLabel: 'C major', loudness: [1, 0] });
    expect(chartSong('f', 1, { segments: segments.slice(1) })).toBeNull();
    expect(chartSong('f', 1, null)).toBeNull();
  });
});

describe('the list of heard songs', () => {
  it('keeps the newest, and a typed name when the song grows', () => {
    const many = Array.from({ length: MAX_HEARD + 3 }, (_, i) => record(`s${i}`, i)).reduce(putHeard, []);
    expect(many).toHaveLength(MAX_HEARD);
    expect(many[0].id).toBe(`s${MAX_HEARD + 2}`);
    const named = putHeard([record('a', 5, { name: 'Mine' })], record('a', 9, { title: 'Found' }));
    expect(named[0]).toMatchObject({ name: 'Mine', title: 'Found', addedAt: 5 });
  });

  it('ignores storage that is not ours', () => {
    localStorage.setItem('seesound.heard', JSON.stringify([record('ok'), { id: 'x' }, null, record('bad', 1, { stripe: [{ root: 40, length: 1 }] })]));
    expect(readHeard().map(({ id }) => id)).toEqual(['ok']);
    localStorage.setItem('seesound.heard', '{oops');
    expect(readHeard()).toEqual([]);
  });

  it('is named by the listener, then the match, then the time', () => {
    expect(heardTitle({ name: 'A', title: 'B', addedAt: 0 }, 'en')).toBe('A');
    expect(heardTitle({ name: ' ', title: 'B', addedAt: 0 }, 'en')).toBe('B');
    expect(heardTitle({ addedAt: new Date(2026, 11, 22, 20, 41).getTime() }, 'ja')).toBe('12月22日 20:41');
  });
});

describe('useHeardSongs', () => {
  const base = { session: { status: 'listening' }, sessionKey: 1, harmony: { changes: [], key: null }, levelStore: { get: () => 0.2 }, music: 0.9, file: null, chart: null, match: null };
  const start = (props = {}) => renderHook((p) => useHeardSongs(p), { initialProps: { ...base, ...props } });
  const hear = (hook, props) => act(() => hook.rerender({ ...base, ...props }));

  it('makes and keeps a poster from the microphone, and starts another after a pause', () => {
    vi.useFakeTimers();
    const hook = start();
    expect(hook.result.current.current).toBeNull();
    const first = { changes: changes(5), key: { label: 'C major' } };
    hear(hook, { harmony: first });
    expect(hook.result.current.current.stripe).toHaveLength(5);
    expect(readHeard()).toHaveLength(1);
    hear(hook, { harmony: first, music: 0.05 });
    act(() => vi.advanceTimersByTime(3000));
    hear(hook, { harmony: first }); // a short quiet passage is still the same song
    expect(hook.result.current.current).not.toBeNull();
    hear(hook, { harmony: first, music: 0.05 });
    act(() => vi.advanceTimersByTime(9000));
    hear(hook, { harmony: first });
    expect(hook.result.current.current).toBeNull();
    hear(hook, { harmony: { ...first, changes: changes(10) } });
    expect(hook.result.current.current.stripe).toHaveLength(5);
    expect(hook.result.current.songs).toHaveLength(2);
  });

  it('starts again after silence too, and does not give the new song the old name', () => {
    vi.useFakeTimers();
    const match = { identifiedAt: Date.now() + 1, song: { title: 'Old', artist: 'X' } };
    const hook = start({ match });
    const harmony = { changes: changes(5), key: null };
    hear(hook, { harmony, match });
    expect(hook.result.current.current.title).toBe('Old');
    hear(hook, { harmony, match, session: { status: 'silent' } });
    act(() => vi.advanceTimersByTime(5000));
    hear(hook, { harmony, match });
    hear(hook, { harmony: { changes: changes(10), key: null }, match });
    expect(hook.result.current.current.title).toBeNull();
  });

  describe('songs that follow each other without a pause', () => {
    const named = (title, secondsIn = 0) => ({ identifiedAt: Date.now(), clipStartedAt: Date.now() - 5000, song: { title, artist: 'X', timecode: secondsIn - 5 } });
    const harmony = (count) => ({ changes: changes(count), key: { label: 'C major' } });
    /** Song A with five chords in its first 40 s, then five chords of the next song, 30 s into it. */
    const playTwo = (hook, between = {}) => {
      hear(hook, { harmony: harmony(5) });
      const match = named('A');
      hear(hook, { harmony: harmony(5), match });
      act(() => vi.advanceTimersByTime(40_000));
      hear(hook, { harmony: harmony(10), match, ...between });
      act(() => vi.advanceTimersByTime(25_000));
    };

    it('gives each its own poster, name and chords', () => {
      vi.useFakeTimers();
      const hook = start();
      playTwo(hook);
      expect(readHeard()[0].stripe).toHaveLength(10);
      const match = named('B', 30);
      hear(hook, { harmony: harmony(10), match });
      const [b, a] = readHeard();
      expect(readHeard()).toHaveLength(2);
      expect(a).toMatchObject({ title: 'A', artist: 'X' });
      expect(a.stripe).toHaveLength(5);
      expect(b).toMatchObject({ title: 'B' });
      expect(b.stripe).toHaveLength(5);
      expect(b.id).not.toBe(a.id);
      expect(hook.result.current.current).toMatchObject({ id: b.id, title: 'B' });
      hear(hook, { harmony: harmony(12), match });
      expect(readHeard().map(({ stripe }) => stripe.length)).toEqual([7, 5]);
    });

    it('leaves the song before whole when the next one is joined halfway through', () => {
      vi.useFakeTimers();
      const hook = start();
      playTwo(hook);
      hear(hook, { harmony: harmony(10), match: named('B', 180) }); // 3 min into it, 65 s after A was recognised
      expect(readHeard().map(({ title }) => title)).toContain('A');
    });

    it('stays one song when it is recognised under another name at the same place', () => {
      vi.useFakeTimers();
      const hook = start();
      playTwo(hook);
      const own = record('lib', 1, { title: 'A (my file)' });
      const match = { ...named('A (my file)', 70), libraryId: 'lib' };
      hear(hook, { harmony: harmony(10), match: { ...match, song: { ...match.song, artist: '' } }, ownSong: own });
      expect(hook.result.current).toMatchObject({ current: own, isOwn: true });
      expect(readHeard()).toEqual([]);
    });

    it('does not name a file after the song the microphone heard before', () => {
      vi.useFakeTimers();
      const hook = start();
      hear(hook, { harmony: harmony(5) });
      const match = named('A');
      hear(hook, { harmony: harmony(5), match });
      hear(hook, { harmony: harmony(5), match, session: { status: 'silent' } });
      act(() => vi.advanceTimersByTime(5000));
      hear(hook, { harmony: harmony(5), match });
      const file = { name: 'Aki - Night song.mp3', size: 9 };
      const opened = { file, sessionKey: 2, harmony: harmony(5) };
      hear(hook, { ...opened, match });
      hear(hook, { ...opened, match: null });
      expect(hook.result.current.current).toMatchObject({ title: 'Night song', artist: 'Aki' });
    });

    it('still knows the song before when nothing was recognised in between', () => {
      vi.useFakeTimers();
      const hook = start();
      playTwo(hook, { match: null });
      expect(hook.result.current.current.title).toBe('A');
      hear(hook, { harmony: harmony(10), match: named('B', 30) });
      expect(readHeard().map(({ title }) => title)).toEqual(['B', 'A']);
    });

    it('stays one song when the same one is recognised again', () => {
      vi.useFakeTimers();
      const hook = start();
      playTwo(hook);
      hear(hook, { harmony: harmony(10), match: named('a', 65) });
      expect(readHeard()).toHaveLength(1);
      expect(readHeard()[0].stripe).toHaveLength(10);
    });

    it('does not bring back a removed song, or list one from the library', () => {
      vi.useFakeTimers();
      const hook = start();
      playTwo(hook);
      act(() => hook.result.current.remove(hook.result.current.current.id));
      const own = record('lib', 1, { title: 'B' });
      hear(hook, { harmony: harmony(10), match: { ...named('B', 30), libraryId: 'lib' }, ownSong: own });
      expect(hook.result.current).toMatchObject({ current: own, isOwn: true });
      expect(readHeard()).toEqual([]);
    });
  });

  it('reads a whole file, once, under its own name', () => {
    const file = { name: 'Aki - Night song.mp3', size: 9 };
    const segments = changes(6).map(({ root }, i) => ({ root, quality: 'minor', start: i * 9, end: i * 9 + 9 }));
    const chart = { segments, key: { label: 'A minor' }, loudness: [0.2, 1] };
    const hook = start({ file, chart });
    expect(hook.result.current.current).toMatchObject({ title: 'Night song', artist: 'Aki', durationS: 54 });
    hear(hook, { file, chart, sessionKey: 2 });
    expect(readHeard()).toHaveLength(1);
  });

  it('uses the listener’s own copy, and leaves removed songs out until they are named', () => {
    const harmony = { changes: changes(5), key: null };
    const hook = start();
    hear(hook, { harmony });
    const { id } = hook.result.current.current;
    act(() => hook.result.current.remove(id));
    hear(hook, { harmony: { ...harmony, changes: changes(6) } });
    expect(readHeard()).toEqual([]);
    act(() => hook.result.current.rename(hook.result.current.current, 'Busker'));
    expect(hook.result.current.current.name).toBe('Busker');
    const own = record('lib', 1, { title: 'Own' });
    hear(hook, { harmony, ownSong: own, match: { identifiedAt: Date.now() + 10, libraryId: 'lib', song: { title: 'Own', artist: '' } } });
    expect(hook.result.current).toMatchObject({ current: own, isOwn: true, songs: [] });
  });
});

describe('where they are found', () => {
  it('shows a waiting poster on Listen, then opens it and takes a name', () => {
    const rename = vi.fn();
    const { rerender } = render(<LivePoster heard={{ current: null, rename }} />);
    expect(screen.getByRole('button', { name: 'Poster' }).disabled).toBe(true);
    rerender(<LivePoster heard={{ current: record('a'), rename }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Poster' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Song name' }), { target: { value: 'Busker' } });
    expect(rename).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), 'Busker');
  });

  it('lists heard songs first in Songs, four at a time', () => {
    const songs = Array.from({ length: 6 }, (_, i) => record(`s${i}`, i, { title: `Song ${i}` }));
    const remove = vi.fn();
    render(<LibraryPanel library={{ songs: [], adding: [] }} heard={{ songs, remove, rename: vi.fn() }} />);
    expect(screen.getAllByRole('button', { name: /^Poster of/ })).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 more' }));
    expect(screen.getAllByRole('button', { name: /^Poster of/ })).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Song 3' }));
    expect(remove).toHaveBeenCalledWith('s3');
    fireEvent.click(screen.getByRole('button', { name: 'Poster of Song 0' }));
    expect(screen.getByRole('textbox', { name: 'Song name' })).toBeTruthy();
  });

  it('has the note colours in the header, all twelve, with the notes playing marked', () => {
    const onColours = vi.fn();
    render(<AppHeader onColours={onColours} />);
    fireEvent.click(screen.getByRole('button', { name: 'Note colours' }));
    expect(onColours).toHaveBeenCalledOnce();
    render(<ColoursSheet musicalKey={null} chord={{ root: 0, quality: 'major' }} onClose={vi.fn()} />);
    const keys = [...screen.getByRole('list', { name: 'Note colours' }).children];
    expect(keys).toHaveLength(12);
    expect(keys.filter((key) => key.classList.contains('is-sounding')).map((key) => key.textContent)).toEqual(['C', 'E', 'G']);
  });
});
