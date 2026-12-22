// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { LibraryPanel } from '../src/components/LibraryPanel.jsx';
import { harmonyColor } from '../src/harmony/colors.js';
import { initialHarmony } from '../src/harmony/state.js';
import { useSavedSong } from '../src/hooks/useSavedSong.js';
import { LearnLyrics } from '../src/learn/LearnLyrics.jsx';
import { PlayAlong, beatOfChord } from '../src/learn/PlayAlong.jsx';
import { SavedSongBar } from '../src/learn/SavedSongBar.jsx';
import { createSilentPlayer } from '../src/learn/silentPlayer.js';

const learnLyrics = vi.hoisted(() => vi.fn());
vi.mock('../src/song/lyrica.js', () => ({ learnLyrics }));

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });

const segment = (start, end, root) => ({ start, end, root, quality: 'major', color: harmonyColor(root, 'major'), beats: 4 });
const CHART = { segments: [segment(0, 2, 0), segment(2, 4, 7)], key: { tonic: 0, mode: 'major', label: 'C major' }, beatSeconds: 0.5 };
const SONG = { id: 's1', title: 'Night bus home', artist: null, durationS: 4, chordCount: 2 };

describe('createSilentPlayer', () => {
  const setup = () => {
    const time = { ms: 0 };
    return { time, player: createSilentPlayer(10, () => time.ms) };
  };

  test('moves only while playing, at the chosen speed', async () => {
    const { time, player } = setup();
    time.ms = 1000;
    expect(player.currentTime).toBe(0);
    await player.play();
    time.ms = 3000;
    expect(player.currentTime).toBe(2);
    player.playbackRate = 0.5;
    time.ms = 5000;
    expect(player.currentTime).toBe(3);
    player.pause();
    time.ms = 9000;
    expect(player.currentTime).toBe(3);
  });

  test('stops at the end and starts over from there', async () => {
    const { time, player } = setup();
    player.currentTime = 99;
    expect(player.currentTime).toBe(10);
    await player.play();
    expect(player.currentTime).toBe(0);
    time.ms = 60000;
    expect(player.ended).toBe(true);
    expect(player.paused).toBe(true);
    player.currentTime = -5;
    expect(player.currentTime).toBe(0);
  });
});

describe('useSavedSong', () => {
  test('opens a song with its saved chords and closes it', async () => {
    const { result } = renderHook(() => useSavedSong(async () => CHART));
    await act(async () => { expect(await result.current.open(SONG)).toBe(true); });
    expect(result.current.saved.chart).toMatchObject({ status: 'ready', chart: CHART });
    expect(result.current.saved.player.duration).toBe(4);
    act(() => result.current.close());
    expect(result.current.saved).toBeNull();
  });

  test('stays closed without chords, and ignores an answer that comes after closing', async () => {
    const { result } = renderHook(({ load }) => useSavedSong(load), { initialProps: { load: async () => null } });
    await act(async () => { expect(await result.current.open(SONG)).toBe(false); });
    let answer;
    const late = renderHook(() => useSavedSong(() => new Promise((resolve) => { answer = resolve; })));
    let opening;
    act(() => { opening = late.result.current.open(SONG); late.result.current.close(); });
    await act(async () => { answer(CHART); expect(await opening).toBe(false); });
    expect(late.result.current.saved).toBeNull();
  });
});

describe('a saved song in Play', () => {
  test('its row in the library opens it; a song without chords is not a button', () => {
    const onOpen = vi.fn();
    const songs = [SONG, { id: 's2', title: 'Old import', artist: null, durationS: 9 }];
    render(<LibraryPanel library={{ songs, adding: [], error: null, addFiles: vi.fn(), removeSong: vi.fn() }} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play along with Night bus home' }));
    expect(onOpen).toHaveBeenCalledWith(songs[0]);
    expect(screen.queryByRole('button', { name: 'Play along with Old import' })).toBeNull();
  });

  test('shows every song after asking for the rest', () => {
    const songs = Array.from({ length: 12 }, (_, i) => ({ ...SONG, id: `n${i}`, title: `Song ${i}` }));
    render(<LibraryPanel library={{ songs, adding: [], error: null, addFiles: vi.fn(), removeSong: vi.fn() }} />);
    expect(screen.queryByText('Song 11')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 more' }));
    expect(screen.getByText('Song 11')).toBeTruthy();
  });

  test('plays, seeks, pauses and closes', async () => {
    const player = createSilentPlayer(4);
    const onClose = vi.fn();
    const { unmount } = render(<SavedSongBar song={SONG} player={player} onClose={onClose} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Play chords' })));
    expect(player.paused).toBe(false);
    fireEvent.change(screen.getByRole('slider', { name: /Position in the song/ }), { target: { value: '2.5' } });
    expect(player.currentTime).toBeGreaterThanOrEqual(2.5);
    fireEvent.click(screen.getByRole('button', { name: 'Close this song' }));
    expect(onClose).toHaveBeenCalledOnce();
    unmount();
    expect(player.paused).toBe(true);
  });

  test('drives the lane, the cards, the speeds and the loop without any sound', async () => {
    const player = createSilentPlayer(4);
    player.currentTime = 2.6;
    render(<PlayAlong harmony={initialHarmony} isListening={false} chart={{ status: 'ready', chart: CHART }} player={player} isSaved />);
    await waitFor(() => expect(document.querySelector('.chord-card').textContent).toContain('G'));
    fireEvent.click(screen.getByRole('radio', { name: '50%' }));
    expect(player.playbackRate).toBe(0.5);
    fireEvent.click(screen.getByRole('button', { name: 'Loop' }));
    await waitFor(() => expect(player.paused).toBe(false));
  });

  test('counts beats from the start of each chord', () => {
    expect([0, 0.6, 1.9, 2.1].map((time) => beatOfChord(CHART, time))).toEqual([1, 2, 4, 1]);
    expect(beatOfChord(CHART, 9)).toBe(0);
    expect(beatOfChord({ ...CHART, beatSeconds: null }, 1)).toBe(0);
    expect(beatOfChord(null, 1)).toBe(0);
  });
});

describe('finding lyrics for a song without a name', () => {
  test('asks first, sends only after both fields are filled, and can search again', async () => {
    learnLyrics.mockResolvedValue(null);
    render(<LearnLyrics fileName="Track 01.mp3" time={null} />);
    expect(learnLyrics).not.toHaveBeenCalled();
    const send = screen.getByRole('button', { name: 'Find lyrics', hidden: true });
    expect(screen.getByLabelText('Song title').value).toBe('Track 01');
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: ' Aoi ' } });
    fireEvent.submit(send.closest('form'));
    expect(learnLyrics).toHaveBeenCalledWith('Aoi', 'Track 01', true, expect.anything());
    fireEvent.click(await screen.findByRole('button', { name: 'Search again' }));
    expect(screen.getByLabelText('Artist').value).toBe('');
  });
});
