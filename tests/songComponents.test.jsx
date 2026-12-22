// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { LyricLine, NowPlaying, SongControls } from '../src/components/SongCard.jsx';
import { harmonyColor } from '../src/harmony/colors.js';

afterEach(() => { cleanup(); vi.useRealTimers(); });

const match = (overrides = {}) => ({
  song: { title: 'Plastic Love', artist: 'Mariya Takeuchi', album: 'Variety', timecode: 30, artwork: 'https://a/600x600bb.jpg', link: 'https://lis.tn/x', ...overrides },
  genre: { label: 'J-Pop' },
  clipStartedAt: Date.now(),
});

describe('LyricLine', () => {
  const synced = (...lines) => ({ synced: lines.map(([time, text]) => ({ time, text })), plain: [] });

  test('says nothing without timed lyrics or a position in the song', () => {
    const { container, rerender } = render(<LyricLine match={match()} lyrics={null} />);
    expect(container.innerHTML).toBe('');
    rerender(<LyricLine match={match()} lyrics={{ synced: [], plain: [{ time: null, text: 'first line' }] }} />);
    expect(container.innerHTML).toBe('');
    rerender(<LyricLine match={match({ timecode: null })} lyrics={synced([5, 'words'])} />);
    expect(container.innerHTML).toBe('');
  });

  test('follows the song, with a note where nobody sings', () => {
    vi.useFakeTimers();
    const { container } = render(<LyricLine match={match()} lyrics={synced([31, 'two'], [33, ''])} />);
    expect(container.textContent).toBe('♪'); // before the first line
    act(() => { vi.advanceTimersByTime(1500); });
    expect(container.textContent).toBe('two');
    act(() => { vi.advanceTimersByTime(2000); });
    expect(container.textContent).toBe('♪');
  });
});

describe('SongControls', () => {
  const songId = (overrides = {}) => ({ enabled: false, setEnabled: vi.fn(), identifyNow: vi.fn(), status: 'idle', error: null, candidate: null, ...overrides });

  test('toggles identification and identifies on demand while listening', () => {
    const s = songId();
    render(<SongControls songId={s} isListening />);
    fireEvent.click(screen.getByRole('switch', { name: 'Name songs automatically' }));
    expect(s.setEnabled).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Name it now' }));
    expect(s.identifyNow).toHaveBeenCalled();
    expect(screen.getByText(/12-second clips of microphone sound per song go to an online recognition service/)).toBeTruthy();
  });

  test('names the provider and clip length the server chose', () => {
    render(<SongControls songId={songId({ online: { enabled: true, provider: 'Shazam', clipSeconds: 5, clipRate: 44100 } })} isListening />);
    expect(screen.getByText(/5-second clips of microphone sound per song go to Shazam/)).toBeTruthy();
  });

  test('disables the button when not listening or busy, and shows status, candidate and errors', () => {
    const { rerender } = render(<SongControls songId={songId()} isListening={false} />);
    expect(screen.getByRole('button', { name: 'Name it now' }).disabled).toBe(true);
    rerender(<SongControls songId={songId({ status: 'identifying' })} isListening />);
    expect(screen.getByRole('button', { name: 'Name it now' }).disabled).toBe(true);
    rerender(<SongControls songId={songId({ status: 'candidate', candidate: { song: { title: 'ENERGY', artist: 'X' } } })} isListening />);
    expect(screen.getByRole('status').textContent).toBe('Possible match: “ENERGY” by X. Double-checking…');
    rerender(<SongControls songId={songId({ status: 'error', error: { message: 'Limit reached' } })} isListening />);
    expect(screen.getByRole('status').textContent).toBe('Limit reached');
    expect(screen.getByRole('status').className).toContain('is-error');
  });
});

describe('LibraryPanel', () => {
  const lib = (overrides = {}) => ({ songs: [], adding: [], error: null, addFiles: vi.fn(), removeSong: vi.fn(), ...overrides });

  test('invites the first song and adds the chosen files', async () => {
    const { LibraryPanel } = await import('../src/components/LibraryPanel.jsx');
    const library = lib();
    const { container } = render(<LibraryPanel library={library} />);
    expect(screen.getByText('Add a song to see its colours')).toBeTruthy();
    const file = new File(['x'], 'A - B.mp3', { type: 'audio/mpeg' });
    fireEvent.change(container.querySelector('input[type=file]'), { target: { files: [file] } });
    expect(library.addFiles).toHaveBeenCalledWith([file]);
  });

  test('lists songs, removes them, and shows progress, errors and overflow', async () => {
    const { LibraryPanel } = await import('../src/components/LibraryPanel.jsx');
    const songs = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, artist: i === 0 ? 'YOASOBI' : null, durationS: 185 }));
    const library = lib({ songs, adding: [{ id: 'n', title: 'New' }], error: 'Couldn’t add “Bad”' });
    render(<LibraryPanel library={library} />);
    expect(screen.getByText('Song 0').nextSibling.textContent).toBe('YOASOBI · 3:05');
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
    expect(screen.getByText('Show 2 more')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Adding “New”…');
    expect(screen.getByRole('alert').textContent).toMatch(/Bad/);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Song 1' }));
    expect(library.removeSong).toHaveBeenCalledWith('s1');
  });

  test('ignores an empty file selection', async () => {
    const { LibraryPanel } = await import('../src/components/LibraryPanel.jsx');
    const library = lib();
    const { container } = render(<LibraryPanel library={library} />);
    fireEvent.change(container.querySelector('input[type=file]'), { target: { files: [] } });
    expect(library.addFiles).not.toHaveBeenCalled();
  });
});

describe('NowPlaying', () => {
  test('names the song with its source and a safe link, and opens it in Play', () => {
    const onLearn = vi.fn();
    render(<NowPlaying match={{ ...match(), source: 'Your library' }} onLearn={onLearn} />);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Plastic Love');
    expect(screen.getByText('Mariya Takeuchi')).toBeTruthy();
    expect(screen.getByText('via Your library')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open song' }).getAttribute('rel')).toBe('noopener noreferrer');
    fireEvent.click(screen.getByRole('button', { name: 'Play along' }));
    expect(onLearn).toHaveBeenCalledOnce();
  });
});

describe('chord stripe', () => {
  test('draws each chord in its colour, as wide as it lasts', async () => {
    const { LibraryPanel, stripeGradient } = await import('../src/components/LibraryPanel.jsx');
    const stripe = [{ root: 0, quality: 'major', length: 3 }, { root: 7, quality: 'major', length: 1 }];
    expect(stripeGradient(stripe)).toBe(`linear-gradient(90deg, ${harmonyColor(0, 'major')} 0.00% 75.00%, ${harmonyColor(7, 'major')} 75.00% 100.00%)`);
    const songs = [{ id: 's', title: 'T', artist: 'A', durationS: 60, chordCount: 2, stripe, keyLabel: 'C major' }];
    render(<LibraryPanel library={{ songs, adding: [], error: null, addFiles: vi.fn(), removeSong: vi.fn() }} />);
    expect(screen.getByRole('img', { name: '2 chords saved' })).toBeTruthy();
  });
});

