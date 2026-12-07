// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Aura } from '../src/components/Aura.jsx';
import { Controls } from '../src/components/Controls.jsx';
import { GenreList, Meters } from '../src/components/Scores.jsx';
import { Stage } from '../src/components/Stage.jsx';
import { FAMILIES } from '../src/genre/taxonomy.js';
import { summarize } from '../src/genre/scoring.js';

afterEach(cleanup);

const ready = { status: 'ready', loaded: 0, total: 0, error: null };
const listening = { status: 'listening', source: 'microphone', error: null };

describe('Stage', () => {
  test('shows the detected family and a live status', () => {
    render(<Stage model={ready} session={listening} summary={summarize({ Music: 0.9, Jazz: 0.5 })} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Jazz & Blues');
    expect(screen.getByRole('status').dataset.tone).toBe('live');
  });

  test('shows a progress bar while the model downloads', () => {
    const { container } = render(<Stage model={{ status: 'loading', loaded: 1, total: 2 }} session={{ status: 'idle' }} summary={null} />);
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
    const { rerender } = render(<GenreList genres={undefined} />);
    expect(screen.getByText(/Scores appear/)).toBeTruthy();
    rerender(<GenreList genres={summarize({ Music: 0.9, Techno: 0.6, Jazz: 0.2 }).genres} />);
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
