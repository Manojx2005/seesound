// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Aura } from '../src/components/Aura.jsx';
import { Controls } from '../src/components/Controls.jsx';
import { DeepNote, GenreList, Meters } from '../src/components/Scores.jsx';
import { Stage } from '../src/components/Stage.jsx';
import { FAMILIES } from '../src/genre/taxonomy.js';
import { summarize } from '../src/genre/scoring.js';
import { genreRows, headlineCandidate } from '../src/ui/display.js';

afterEach(cleanup);

const ready = { status: 'ready', loaded: 0, total: 0, error: null };
const listening = { status: 'listening', source: 'microphone', error: null };

describe('Stage', () => {
  test('shows the detected family and a live status', () => {
    render(<Stage model={ready} session={listening} shown={headlineCandidate({ summary: summarize({ Music: 0.9, Jazz: 0.5 }), session: listening })} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Jazz & Blues');
    expect(screen.getByRole('status').dataset.tone).toBe('live');
  });

  test('shows a progress bar while the model downloads', () => {
    const { container } = render(<Stage model={{ status: 'loading', loaded: 1, total: 2 }} session={{ status: 'idle' }} shown={null} />);
    expect(container.querySelector('.progress-fill').style.transform).toBe('scaleX(0.5)');
  });
});

describe('Controls', () => {
  const handlers = () => ({ onMicrophone: vi.fn(), onFile: vi.fn(), onStop: vi.fn() });

  test('buttons are disabled until the model is ready', () => {
    render(<Controls isReady={false} isActive={false} player={null} {...handlers()} />);
    expect(screen.getByRole('button', { name: 'Listen with microphone' }).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
  });

  test('wires microphone, file and stop actions', () => {
    const h = handlers();
    const { container } = render(<Controls isReady isActive player={null} {...h} />);
    fireEvent.click(screen.getByRole('button', { name: 'Listen with microphone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    const file = new File(['x'], 'song.mp3', { type: 'audio/mpeg' });
    fireEvent.change(container.querySelector('input[type=file]'), { target: { files: [file] } });
    expect(h.onMicrophone).toHaveBeenCalledOnce();
    expect(h.onStop).toHaveBeenCalledOnce();
    expect(h.onFile).toHaveBeenCalledWith(file);
  });

  test('mounts and removes the audio player element', () => {
    const player = document.createElement('audio');
    const { container, unmount } = render(<Controls isReady isActive player={player} {...handlers()} />);
    expect(container.querySelector('.player-slot').contains(player)).toBe(true);
    unmount();
    expect(player.isConnected).toBe(false);
  });
});

describe('scores', () => {
  test('GenreList shows a hint before results, then ranked rows', () => {
    const { rerender } = render(<GenreList rows={undefined} />);
    expect(screen.getByText(/Scores appear/)).toBeTruthy();
    rerender(<GenreList rows={genreRows(summarize({ Music: 0.9, Techno: 0.6, Jazz: 0.2 }), null)} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows[0].textContent).toContain('Techno');
    expect(rows[0].textContent).toContain('60%');
  });

  test('Meters shows the music percentage or a dash', () => {
    const { rerender } = render(<Meters level={0.1} music={undefined} />);
    expect(screen.getByText('–')).toBeTruthy();
    rerender(<Meters level={0.1} music={0.91} />);
    expect(screen.getByText('91%')).toBeTruthy();
  });
});

describe('Aura', () => {
  test('renders one field per family and lights the leader', () => {
    const { container } = render(<Aura families={summarize({ Music: 0.9, Opera: 0.7 }).families} />);
    const blobs = container.querySelectorAll('.blob');
    expect(blobs).toHaveLength(FAMILIES.length);
    const classical = blobs[FAMILIES.findIndex((f) => f.id === 'classical')];
    expect(Number(classical.style.opacity)).toBeGreaterThan(0.8);
  });

  test('is dark with no results', () => {
    const { container } = render(<Aura families={undefined} />);
    expect([...container.querySelectorAll('.blob')].every((b) => b.style.opacity === '0')).toBe(true);
  });
});

describe('GenreList with MAEST styles and DeepNote', () => {
  test('titles the list "Styles heard" for detailed rows', () => {
    render(<GenreList rows={[{ label: 'Electronic---House', name: 'House', group: 'Electronic', color: '#00c8ff', score: 0.59 }]} isDetailed />);
    expect(screen.getByRole('heading', { name: 'Styles heard' })).toBeTruthy();
    expect(screen.getByRole('listitem').textContent).toBe('HouseElectronic59%');
  });

  test('DeepNote explains loading, failure, and hides when ready', () => {
    const { rerender, container } = render(<DeepNote status={{ status: 'waiting', loaded: 0, total: 0 }} />);
    expect(container.textContent).toMatch(/load after the main model/);
    rerender(<DeepNote status={{ status: 'loading', loaded: 40e6, total: 92e6 }} />);
    expect(container.textContent).toMatch(/40 of 92 MB/);
    rerender(<DeepNote status={{ status: 'loading', loaded: 0, total: 0 }} />);
    expect(container.textContent).toBe('Loading detailed styles (MAEST)…');
    rerender(<DeepNote status={{ status: 'error' }} />);
    expect(container.textContent).toMatch(/couldn’t load/);
    rerender(<DeepNote status={{ status: 'ready' }} />);
    expect(container.textContent).toBe('');
  });
});
