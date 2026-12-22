// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Controls, DockStatus, LoadProgress } from '../src/components/Controls.jsx';
import { DeepNote, GenreList } from '../src/components/Scores.jsx';
import { Stage } from '../src/components/Stage.jsx';
import { createLevelStore } from '../src/hooks/levelStore.js';
import { summarize } from '../src/genre/scoring.js';
import { genreRows, headlineCandidate } from '../src/ui/display.js';

afterEach(cleanup);

const ready = { status: 'ready', loaded: 0, total: 0, error: null };
const emptyLens = { snapshot: () => [], subscribe: () => () => {} };
const listening = { status: 'listening', source: 'microphone', error: null };

describe('Stage', () => {
  test('shows the style heard', () => {
    render(<Stage session={listening} store={emptyLens}
      shown={headlineCandidate({ summary: summarize({ Music: 0.9, Jazz: 0.5 }), session: listening })} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Jazz & Blues');
  });

  test('says it is waiting before a style is known', () => {
    render(<Stage session={{ status: 'idle' }} store={emptyLens} shown={null} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Waiting for music');
  });

  test('names the song once it is known, and opens the full lists', () => {
    const onMore = vi.fn();
    render(<Stage session={listening} store={emptyLens} shown={null} match={{ song: { title: 'Plastic Love', artist: 'Mariya Takeuchi' } }} onMore={onMore} />);
    fireEvent.click(screen.getByRole('button', { name: 'Plastic Love' }));
    expect(screen.getByText('Mariya Takeuchi')).toBeTruthy();
    expect(onMore).toHaveBeenCalledOnce();
  });
});

describe('DockStatus and LoadProgress', () => {
  const dock = (props) => render(<DockStatus model={ready} session={listening} levelStore={createLevelStore()} {...props} />);

  test('says it hears music, a quiet input, or an error', () => {
    dock({ music: 0.9 });
    expect(screen.getByRole('status').textContent).toBe('Hearing music clearly');
    expect(screen.getByRole('status').dataset.tone).toBe('live');
    cleanup();
    dock({ music: 0.9, gainDb: 24, isBoosted: true });
    expect(screen.getByRole('status').textContent).toMatch(/24 dB/);
    cleanup();
    dock({ session: { status: 'error', error: 'No microphone' } });
    expect(screen.getByRole('status')).toMatchObject({ textContent: 'No microphone' });
    expect(screen.getByRole('status').dataset.tone).toBe('error');
  });

  test('while a file plays, only trouble is written', () => {
    dock({ isPlaying: true, model: { status: 'loading', loaded: 0, total: 0 } });
    expect(screen.getByRole('status').className).toBe('sr-only');
    cleanup();
    dock({ isPlaying: true, session: { status: 'error', error: 'Bad file' } });
    expect(screen.getByRole('status').className).toContain('dock-notice');
    expect(screen.queryByRole('meter')).toBeNull();
  });

  test('shows a progress bar while the model downloads', () => {
    const { container, rerender } = render(<LoadProgress model={{ status: 'loading', loaded: 1, total: 2 }} />);
    expect(container.querySelector('.progress-fill').style.transform).toBe('scaleX(0.5)');
    rerender(<LoadProgress model={ready} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('Controls', () => {
  const handlers = () => ({ onMicrophone: vi.fn(), onFile: vi.fn(), onStop: vi.fn() });

  test('buttons are disabled until the model is ready', () => {
    render(<Controls isReady={false} isActive={false} player={null} {...handlers()} />);
    expect(screen.getByRole('button', { name: 'Listen' }).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
  });

  test('wires microphone, file and stop actions', () => {
    const h = handlers();
    const { container, rerender } = render(<Controls isReady isActive={false} player={null} {...h} />);
    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));
    rerender(<Controls isReady isActive player={null} {...h} />);
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    const file = new File(['x'], 'song.mp3', { type: 'audio/mpeg' });
    fireEvent.change(container.querySelector('input[type=file]'), { target: { files: [file] } });
    expect(h.onMicrophone).toHaveBeenCalledOnce();
    expect(h.onStop).toHaveBeenCalledOnce();
    expect(h.onFile).toHaveBeenCalledWith(file);
  });

  test('shows the player only while a file is open', () => {
    const { rerender } = render(<Controls isReady isActive player={null} {...handlers()} />);
    expect(screen.queryByRole('group', { name: 'Audio player' })).toBeNull();
    rerender(<Controls isReady isActive player={document.createElement('audio')} {...handlers()} />);
    expect(screen.getByRole('group', { name: 'Audio player' })).toBeTruthy();
  });
});

describe('scores', () => {
  test('GenreList shows a hint before results, then ranked rows', () => {
    const { rerender } = render(<GenreList rows={undefined} />);
    expect(screen.getByText(/A few seconds/)).toBeTruthy();
    rerender(<GenreList rows={genreRows(summarize({ Music: 0.9, Techno: 0.6, Jazz: 0.2 }), null)} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows[0].textContent).toContain('Techno');
    expect(rows[0].textContent).toContain('60%');
  });
});

describe('GenreList with MAEST styles and DeepNote', () => {
  test('shows the family of a detailed style on request', () => {
    render(<GenreList rows={[{ label: 'Electronic---House', name: 'House', group: 'Electronic', color: '#00c8ff', score: 0.59 }]} isDetailed />);
    expect(screen.getByRole('heading', { name: 'Styles' })).toBeTruthy();
    expect(screen.getByRole('listitem').textContent).toBe('House59%');
    fireEvent.click(screen.getByRole('button', { name: 'More styles' }));
    expect(screen.getByRole('listitem').textContent).toBe('HouseElectronic59%');
  });

  test('DeepNote explains loading, failure, and hides when ready', () => {
    const { rerender, container } = render(<DeepNote status={{ status: 'waiting', loaded: 0, total: 0 }} />);
    expect(container.textContent).toMatch(/on the way/);
    rerender(<DeepNote status={{ status: 'loading', loaded: 40e6, total: 92e6 }} />);
    expect(container.textContent).toMatch(/40 of 92 MB/);
    rerender(<DeepNote status={{ status: 'loading', loaded: 0, total: 0 }} />);
    expect(container.textContent).toBe('Loading more styles…');
    rerender(<DeepNote status={{ status: 'error' }} />);
    expect(container.textContent).toMatch(/could not be loaded/);
    rerender(<DeepNote status={{ status: 'ready' }} />);
    expect(container.textContent).toBe('');
  });
});
