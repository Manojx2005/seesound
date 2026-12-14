// @vitest-environment jsdom
import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SongControls } from '../src/components/SongCard.jsx';
import { useSongProgressions } from '../src/progressions/useSongProgressions.js';
import { encodeChord } from '../src/progressions/degrees.js';
import { setLang } from '../src/ui/i18n/index.js';

const changes = [0, 7, 9, 5, 0, 7].map((root) => ({ root, quality: root === 9 ? 'minor' : 'major' }));
const known = { song: { title: 'Song', artist: 'Artist' } };
const unknown = { song: { title: 'Other Song', artist: 'Artist' } };
const sequence = changes.map((chord) => encodeChord(chord)).join('');
afterEach(() => { cleanup(); setLang('en'); });

describe('recognition progressions', () => {
  it('loads lazily and updates the reported candidate and confirmed match when chords arrive', async () => {
    const load = vi.fn().mockResolvedValue({ 'song|artist': sequence });
    const { result, rerender } = renderHook(({ match, candidate, live }) => useSongProgressions(match, candidate, live, load),
      { initialProps: { match: null, candidate: null, live: [] } });
    expect(load).not.toHaveBeenCalled();
    rerender({ match: null, candidate: known, live: [] });
    expect(result.current.candidate).toBe(known);
    await waitFor(() => expect(load).toHaveBeenCalledOnce());
    rerender({ match: null, candidate: known, live: changes });
    await waitFor(() => expect(result.current.candidate.chordCheck).toMatchObject({ checked: true, agreement: 1 }));
    expect(result.current.songSequence).toBeNull();
    rerender({ match: known, candidate: unknown, live: changes });
    expect(result.current.match.chordCheck).toMatchObject({ checked: true, agreement: 1, chordsMismatch: false });
    expect(result.current.candidate).toBe(unknown);
    expect(result.current.songSequence).toBe(sequence);
    rerender({ match: unknown, candidate: null, live: changes });
    expect(result.current.songSequence).toBeNull();
    expect(load).toHaveBeenCalledOnce();
  });

  it('loads the shipped catalog by matching normalized names', async () => {
    const match = { song: { title: ' With or Without You ', artist: 'u2' } };
    const { result } = renderHook(() => useSongProgressions(match, null, []));
    await waitFor(() => expect(result.current.songSequence).toMatch(/[A-X]/));
  });

  it('reports a load failure and retries when a new song is identified', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ 'song|artist': sequence });
    const { result, rerender } = renderHook((match) => useSongProgressions(match, null, changes, load), { initialProps: unknown });
    await waitFor(() => expect(result.current.progressionError).toBe(true));
    rerender(known);
    expect(result.current.progressionError).toBe(false);
    await waitFor(() => expect(result.current.songSequence).toBe(sequence));
  });

  it('shows a candidate chord mismatch and localizes chart loading failures', () => {
    setLang('ja');
    const candidate = { ...known, chordCheck: { checked: true, agreement: 0.5, chordsMismatch: true } };
    const { rerender } = render(<SongControls songId={{ status: 'candidate', candidate }} isListening />);
    expect(screen.getByText('聴き取ったコードがこの曲と一致しません。')).toBeTruthy();
    rerender(<SongControls songId={{ status: 'match', progressionError: true }} isListening />);
    expect(screen.getByText('曲のコード譜を読み込めませんでした。')).toBeTruthy();
  });
});

it('uses Hindi excerpts for suggestions without treating other sections as mismatches', async () => {
  const hit = { song: { title: 'Tum Hi Ho', artist: 'Arijit Singh' } };
  const { result } = renderHook(() => useSongProgressions(hit, hit, changes));
  await waitFor(() => expect(result.current.songSequence).toMatch(/^TKAO/));
  expect(result.current.candidate.chordCheck).toBeUndefined();
  expect(result.current.match.chordCheck).toBeUndefined();
});
