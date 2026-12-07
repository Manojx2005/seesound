// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { micConstraints } from '../src/audio/audioEngine.js';
import { Controls } from '../src/components/Controls.jsx';
import { JapanCard } from '../src/components/JapanCard.jsx';
import { Meters } from '../src/components/Scores.jsx';
import { summarize } from '../src/genre/scoring.js';
import { headline, levelReadout } from '../src/ui/copy.js';

afterEach(cleanup);

const japan = (japanese, isJapanese = japanese >= 0.5) => ({
  japanese,
  isJapanese,
  top: { id: 'anime', label: 'Anime song', share: 0.6 },
  ranked: [
    { id: 'anime', label: 'Anime song', share: 0.6 },
    { id: 'jpop', label: 'J-pop', share: 0.3 },
    { id: 'enka', label: 'Enka', share: 0.05 },
    { id: 'taiko', label: 'Taiko', share: 0.05 },
  ],
});

describe('micConstraints', () => {
  test('turns voice processing off and pins a chosen device', () => {
    expect(micConstraints(null).audio).toEqual({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });
    expect(micConstraints('usb-1').audio.deviceId).toEqual({ exact: 'usb-1' });
  });
});

describe('levelReadout', () => {
  test('maps dBFS onto the meter and labels it', () => {
    expect(levelReadout(0.1)).toMatchObject({ text: '-20 dB', hint: null });
    expect(levelReadout(0.1).fraction).toBeCloseTo(0.75);
    expect(levelReadout(0)).toEqual({ fraction: 0, text: '–', hint: null });
  });

  test('explains boosting only when the steady flag says so', () => {
    expect(levelReadout(0.003).hint).toBeNull();
    expect(levelReadout(0.003, 24, false).hint).toBeNull();
    expect(levelReadout(0.003, 24, true).hint).toBe('Quiet input, boosted +24 dB for analysis.');
    expect(levelReadout(0.0005, 45).hint).toMatch(/move the mic closer/);
  });
});

describe('headline with Japanese styles', () => {
  const summary = summarize({ Music: 0.9, 'Pop music': 0.6, 'Rock music': 0.3, Jazz: 0.1 });
  const session = { status: 'listening', source: 'microphone' };

  test('adds the Japanese style when likely', () => {
    expect(headline(summary, session, japan(0.8)).subtitle).toBe('Japanese · Anime song · Pop · Rock');
  });

  test('keeps the plain genres when not Japanese or unknown', () => {
    expect(headline(summary, session, japan(0.2)).subtitle).toBe('Pop · Rock · Jazz');
    expect(headline(summary, session).subtitle).toBe('Pop · Rock · Jazz');
  });
});

describe('Meters', () => {
  test('shows the dB value and a quiet-input hint', () => {
    const { rerender } = render(<Meters level={0.003} gainDb={24} isBoosted music={0.5} />);
    expect(screen.getByText('-50 dB')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/\+24 dB/);
    rerender(<Meters level={0.3} gainDb={0} music={0.5} />);
    expect(screen.getByRole('status').textContent).toBe(''); // the row stays, empty, so nothing below moves
  });
});

describe('Controls microphone picker', () => {
  const base = { isReady: true, isActive: false, player: null, onMicrophone: vi.fn(), onFile: vi.fn(), onStop: vi.fn() };

  test('is hidden when no inputs are known', () => {
    render(<Controls {...base} />);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  test('lists inputs and reports the choice', () => {
    const onChooseInput = vi.fn();
    render(<Controls {...base} inputs={[{ id: 'usb-1', label: 'USB Mic' }]} inputId={null} onChooseInput={onChooseInput} />);
    const select = screen.getByRole('combobox', { name: 'Microphone' });
    expect(screen.getByRole('option', { name: 'System default' })).toBeTruthy();
    fireEvent.change(select, { target: { value: 'usb-1' } });
    expect(onChooseInput).toHaveBeenCalledWith('usb-1');
  });
});

describe('JapanCard', () => {
  test('shows loading and error notes before results', () => {
    const { rerender } = render(<JapanCard japanese={null} isJapanese={false} status="loading" />);
    expect(screen.getByText(/Loading the Japanese-style model/)).toBeTruthy();
    rerender(<JapanCard japanese={null} isJapanese={false} status="error" />);
    expect(screen.getByText(/couldn’t load/)).toBeTruthy();
    rerender(<JapanCard japanese={null} isJapanese={false} status="ready" />);
    expect(screen.getByText(/Appears with the genre scores/)).toBeTruthy();
  });

  test('lists the top 3 styles only when the music is likely Japanese', () => {
    const { rerender } = render(<JapanCard japanese={japan(0.8)} isJapanese status="ready" />);
    expect(screen.getByText('80%')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getAllByRole('listitem')[0].textContent).toBe('Anime song60%');
    rerender(<JapanCard japanese={japan(0.2)} isJapanese={false} status="ready" />);
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  test('shows the MAEST style with its source when MAEST found it', () => {
    render(<JapanCard japanese={{ japanese: 0.6, top: { id: 'maest', label: 'City Pop' }, ranked: [], source: 'MAEST' }} isJapanese status="ready" />);
    expect(screen.getByRole('listitem').textContent).toBe('City PopMAEST');
  });
});
