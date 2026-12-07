// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Lyrics, SongCard, SongControls } from '../src/components/SongCard.jsx';

afterEach(() => { cleanup(); vi.useRealTimers(); });

const match = (overrides = {}) => ({
  song: { title: 'Plastic Love', artist: 'Mariya Takeuchi', album: 'Variety', timecode: 30, artwork: 'https://a/600x600bb.jpg', link: 'https://lis.tn/x', ...overrides },
  genre: { label: 'J-Pop' },
  clipStartedAt: Date.now(),
});

describe('SongCard', () => {
  test('shows art, title, artist, album, genre and a safe external link', () => {
    render(<SongCard match={match()} />);
    expect(screen.getByRole('img', { name: 'Album art for Variety' }).getAttribute('src')).toBe('https://a/600x600bb.jpg');
    expect(screen.getByText('Plastic Love')).toBeTruthy();
    expect(screen.getByText('Mariya Takeuchi · Variety')).toBeTruthy();
    expect(screen.getByText('J-Pop')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open song' }).getAttribute('rel')).toBe('noopener noreferrer');
  });

  test('works without art, album or link', () => {
    const { container } = render(<SongCard match={{ ...match({ artwork: null, album: null, link: null }), genre: null }} />);
    expect(container.querySelector('.song-art-empty')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('Lyrics', () => {
  test('shows nothing without lyrics, and notes instrumentals and untimed lyrics', () => {
    const { container, rerender } = render(<Lyrics match={match()} lyrics={null} />);
    expect(container.textContent).toBe('');
    rerender(<Lyrics match={match()} lyrics={{ synced: [], plain: [], instrumental: true }} />);
    expect(container.textContent).toMatch(/Instrumental/);
    rerender(<Lyrics match={match()} lyrics={{ synced: [], plain: [{ time: null, text: 'first line' }], instrumental: false }} />);
    expect(container.textContent).toMatch(/aren’t timed/);
    rerender(<Lyrics match={match()} lyrics={{ synced: [], plain: [], instrumental: false }} />);
    expect(container.textContent).toBe('');
  });

  test('follows the song position and colours the current line', () => {
    vi.useFakeTimers();
    const lyrics = { synced: [{ time: 29, text: 'one' }, { time: 31, text: 'two' }, { time: 33, text: '' }], plain: [], instrumental: false };
    const { container } = render(<Lyrics match={match()} lyrics={lyrics} color="#ff5fa2" />);
    const now = () => container.querySelector('.lyric-now');
    expect(now().textContent).toBe('one');
    expect(now().style.color).toBe('rgb(255, 95, 162)');
    act(() => { vi.advanceTimersByTime(1500); });
    expect(now().textContent).toBe('two');
    act(() => { vi.advanceTimersByTime(2000); });
    expect(now().textContent).toBe('♪'); // empty LRC line = instrumental break
  });

  test('shows a note symbol before the first line', () => {
    const lyrics = { synced: [{ time: 100, text: 'later' }], plain: [], instrumental: false };
    const { container } = render(<Lyrics match={match()} lyrics={lyrics} />);
    expect(container.querySelector('.lyric-now').textContent).toBe('♪');
  });
});

describe('SongControls', () => {
  const songId = (overrides = {}) => ({ enabled: false, setEnabled: vi.fn(), identifyNow: vi.fn(), status: 'idle', error: null, candidate: null, ...overrides });

  test('toggles identification and identifies on demand while listening', () => {
    const s = songId();
    render(<SongControls songId={s} isListening />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Identify songs online' }));
    expect(s.setEnabled).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Identify now' }));
    expect(s.identifyNow).toHaveBeenCalled();
    expect(screen.getByText(/Sends 10 s of audio to AudD/)).toBeTruthy();
  });

  test('disables the button when not listening or busy, and shows status, candidate and errors', () => {
    const { rerender } = render(<SongControls songId={songId()} isListening={false} />);
    expect(screen.getByRole('button', { name: 'Identify now' }).disabled).toBe(true);
    rerender(<SongControls songId={songId({ status: 'identifying' })} isListening />);
    expect(screen.getByRole('button', { name: 'Identify now' }).disabled).toBe(true);
    rerender(<SongControls songId={songId({ status: 'candidate', candidate: { song: { title: 'ENERGY', artist: 'X' } } })} isListening />);
    expect(screen.getByRole('status').textContent).toBe('Possible match: “ENERGY” by X. Double-checking…');
    rerender(<SongControls songId={songId({ status: 'error', error: { message: 'Limit reached' } })} isListening />);
    expect(screen.getByRole('status').textContent).toBe('Limit reached');
    expect(screen.getByRole('status').className).toContain('is-error');
  });
});
