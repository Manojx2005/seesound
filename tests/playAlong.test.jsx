// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { harmonyColor } from '../src/harmony/colors.js';
import { initialHarmony } from '../src/harmony/state.js';
import { ChordCard } from '../src/learn/ChordCard.jsx';
import { ColorChart } from '../src/learn/ColorChart.jsx';
import { PlayAlong, fileMoment } from '../src/learn/PlayAlong.jsx';
import { encodeChord } from '../src/progressions/degrees.js';
import { ChordBloom, ChordGlow, glowStyle } from '../src/visual/ChordLight.jsx';
import { setLang } from '../src/ui/i18n/index.js';

const decodeFile = vi.hoisted(() => vi.fn());
vi.mock('../src/audio/decode.js', () => ({ decodeFile }));
const { useChordChart } = await import('../src/learn/useChordChart.js');

const C_MAJOR = { tonic: 0, mode: 'major', label: 'C major' };
const change = (id, root, quality) => ({ id, root, quality, color: harmonyColor(root, quality), time: id });
const segment = (start, end, root, quality) => ({ start, end, root, quality, color: harmonyColor(root, quality), beats: 4 });
const CHART = {
  segments: [segment(0, 2, 0, 'major'), segment(2, 4, 9, 'minor'), segment(5, 7, 7, 'major')],
  key: C_MAJOR, beatSeconds: 0.5, beats: [],
};

afterEach(() => {
  cleanup();
  setLang('en');
});

describe('ChordCard', () => {
  it('shows the name, role, notes and hint', () => {
    render(<ChordCard title="Next" chord={{ root: 7, quality: 'major' }} musicalKey={C_MAJOR} hint="in 2 beats" />);
    expect(screen.getByText('G')).toBeTruthy();
    expect(screen.getByText('V · tension, leads home (dominant)')).toBeTruthy();
    expect(screen.getByText('G · B · D')).toBeTruthy();
    expect(screen.getByText('in 2 beats')).toBeTruthy();
  });

  it('keeps its shape when empty, and marks guesses', () => {
    const { container, rerender } = render(<ChordCard title="Now" chord={null} />);
    expect(container.querySelector('.chord-card.is-empty')).toBeTruthy();
    expect(container.querySelectorAll('p')).toHaveLength(4);
    rerender(<ChordCard title="Next" chord={{ root: 0, quality: 'major' }} isGuess />);
    expect(container.querySelector('.chord-card.is-guess')).toBeTruthy();
  });
});

describe('ColorChart', () => {
  it('lists all 24 chords round the circle of fifths with their colours', () => {
    const { container } = render(<ColorChart />);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map((row) => row.querySelector('th').textContent)).toEqual(['C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'A♭', 'E♭', 'B♭', 'F']);
    expect(container.querySelectorAll('.chart-cell')).toHaveLength(24);
    expect(container.querySelector('.chart-swatch').style.getPropertyValue('--c')).toBe(harmonyColor(0, 'major'));
    expect(screen.getByText(/No key yet/)).toBeTruthy();
  });

  it('numbers the chords of the key and rings the current one', () => {
    const { container } = render(<ColorChart musicalKey={C_MAJOR} current={{ root: 9, quality: 'minor' }} />);
    expect([...container.querySelectorAll('.in-key .chart-numeral')].map((n) => n.textContent)).toEqual(['I', 'V', 'ii', 'vi', 'iii', 'IV']);
    expect(container.querySelector('.is-current .chart-name').textContent).toBe('Am');
  });

  it('speaks Japanese', () => {
    setLang('ja');
    render(<ColorChart musicalKey={C_MAJOR} />);
    expect(screen.getByText('色とコードの対応表')).toBeTruthy();
    expect(screen.getByText(/ハ長調/)).toBeTruthy();
  });
});

describe('harmony light', () => {
  it('maps key, chord and tension to the glow', () => {
    expect(glowStyle(change(1, 7, 'major'), C_MAJOR)).toEqual({
      '--key': harmonyColor(0, 'major'), '--chord': harmonyColor(7, 'major'), '--tension': '0.90', isTense: true,
    });
    expect(glowStyle(change(1, 0, 'major'), C_MAJOR)).toMatchObject({ '--tension': '0.15', isTense: false });
    expect(glowStyle(null, null)).toEqual({ '--key': 'transparent', '--chord': 'transparent', '--tension': '0.30', isTense: false });
  });

  it('renders the glow and a bloom per change', () => {
    const { container, rerender } = render(<><ChordGlow change={change(1, 5, 'major')} musicalKey={C_MAJOR} /><ChordBloom change={null} /></>);
    expect(container.querySelector('.chord-glow.is-tense')).toBeNull();
    expect(container.querySelector('.chord-bloom')).toBeNull();
    rerender(<ChordBloom change={change(2, 9, 'minor')} />);
    expect(container.querySelector('.chord-bloom').style.getPropertyValue('--c')).toBe(harmonyColor(9, 'minor'));
  });
});

describe('fileMoment', () => {
  it('counts down beats to the next chord', () => {
    expect(fileMoment(CHART, 0.6)).toMatchObject({ index: 0, now: CHART.segments[0], next: CHART.segments[1], hint: 'in 3 beats' });
    expect(fileMoment(CHART, 1.7).hint).toBe('on the next beat');
  });

  it('counts seconds in a gap, or without a beat', () => {
    expect(fileMoment(CHART, 4.2)).toMatchObject({ index: -1, now: null, next: CHART.segments[2], hint: 'in 0.8 s' });
    expect(fileMoment({ ...CHART, beatSeconds: null }, 1).hint).toBe('in 1.0 s');
    expect(fileMoment(CHART, 6)).toMatchObject({ now: CHART.segments[2], next: null, hint: null });
  });
});

describe('PlayAlong', () => {
  const none = { status: 'none', chart: null, error: null };

  it('invites the learner to start', () => {
    render(<PlayAlong harmony={initialHarmony} isListening={false} chart={none} player={null} />);
    expect(screen.getByRole('status').textContent).toMatch(/Start the microphone/);
    expect(document.querySelectorAll('.lane-slot')).toHaveLength(8);
  });

  it('predicts the next chord live from the progression so far', () => {
    const changes = [change(1, 0, 'major'), change(2, 7, 'major'), change(3, 9, 'minor'), change(4, 5, 'major'), change(5, 0, 'major'), change(6, 7, 'major')];
    render(<PlayAlong harmony={{ ...initialHarmony, key: C_MAJOR, changes }} isListening chart={none} player={null} />);
    expect(screen.getByRole('status').textContent).toMatch(/Live/);
    const next = document.querySelectorAll('.chord-card')[1];
    expect(next.classList.contains('is-guess')).toBe(true);
    expect(next.textContent).toContain('Am');
    expect(next.textContent).toContain('this progression came before');
    expect(document.querySelector('.lane-slot.is-next').textContent).toBe('Am?');
  });

  it('shows examples in the reserved line and uses an aligned song chord in the Next card', () => {
    const changes = [change(1, 0, 'major'), change(2, 7, 'major'), change(3, 9, 'minor'), change(4, 5, 'major')];
    const harmony = { ...initialHarmony, key: C_MAJOR, changes };
    const sequence = [...changes, change(5, 2, 'minor')].map((chord) => encodeChord(chord)).join('');
    const { container, rerender } = render(<PlayAlong harmony={initialHarmony} isListening chart={none} />);
    const line = container.querySelector('.learn-progression');
    expect(line.textContent).toBe('');
    rerender(<PlayAlong harmony={harmony} isListening chart={none} songSequence={sequence} />);
    expect(line.textContent).toMatch(/^I–V–vi–IV · also in:/);
    expect(container.querySelectorAll('.chord-card')[1].textContent).toContain('Dm');
    expect(screen.getByText('From the recognised song’s chord chart')).toBeTruthy();
    setLang('ja');
    rerender(<PlayAlong harmony={harmony} isListening chart={none} progressionError />);
    expect(line.textContent).toBe('曲のコード譜を読み込めませんでした。');
  });

  it('says when a file is being charted or could not be', () => {
    const { rerender } = render(<PlayAlong harmony={initialHarmony} isListening chart={{ status: 'working' }} player={null} />);
    expect(screen.getByRole('status').textContent).toMatch(/Working out/);
    rerender(<PlayAlong harmony={initialHarmony} isListening chart={{ status: 'error' }} player={null} />);
    expect(screen.getByRole('status').textContent).toMatch(/could not be charted/);
  });

  it('follows the play position through a charted file', async () => {
    const player = { currentTime: 2.6 };
    render(<PlayAlong harmony={initialHarmony} isListening chart={{ status: 'ready', chart: CHART }} player={player} />);
    await waitFor(() => expect(document.querySelector('.chord-lane-track').style.getPropertyValue('--t')).toBe('2.600'));
    const [now, next] = document.querySelectorAll('.chord-card');
    expect(now.textContent).toContain('Am');
    expect(now.textContent).toContain('vi · home (tonic)');
    expect(next.textContent).toContain('G');
    expect(next.textContent).toContain('in 3 beats');
    expect(document.querySelector('.lane-block.is-now').textContent).toBe('Am');
    expect(document.querySelectorAll('.lane-block.is-past')).toHaveLength(1);
  });
});

describe('useChordChart', () => {
  let workers;
  beforeEach(() => {
    workers = [];
    vi.stubGlobal('Worker', class {
      constructor() { this.posted = []; this.terminate = vi.fn(); workers.push(this); }
      postMessage(message) { this.posted.push(message); }
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('does nothing without a file', () => {
    const { result } = renderHook(() => useChordChart(null));
    expect(result.current.status).toBe('none');
  });

  it('decodes the file and charts it in a worker', async () => {
    decodeFile.mockResolvedValue({ samples: new Float32Array(4), sampleRate: 22050 });
    const { result } = renderHook(({ file }) => useChordChart(file), { initialProps: { file: { name: 'song.mp3' } } });
    expect(result.current.status).toBe('working');
    await waitFor(() => expect(workers[0].posted).toHaveLength(1));
    expect(workers[0].posted[0].sampleRate).toBe(22050);
    act(() => workers[0].onmessage({ data: { id: 1, chart: CHART } }));
    expect(result.current).toEqual({ status: 'ready', chart: CHART, error: null });
    expect(workers[0].terminate).toHaveBeenCalled();
  });

  it('reports decode and worker failures', async () => {
    decodeFile.mockRejectedValueOnce(new Error('bad file'));
    const { result } = renderHook(({ file }) => useChordChart(file), { initialProps: { file: { name: 'broken.mp3' } } });
    await waitFor(() => expect(result.current).toMatchObject({ status: 'error', error: 'bad file' }));

    decodeFile.mockResolvedValue({ samples: new Float32Array(4), sampleRate: 22050 });
    const second = renderHook(({ file }) => useChordChart(file), { initialProps: { file: { name: 'other.mp3' } } });
    act(() => workers.at(-1).onmessage({ data: { id: 1, error: 'boom' } }));
    expect(second.result.current).toMatchObject({ status: 'error', error: 'boom' });
    act(() => workers.at(-1).onerror({ message: 'crashed' }));
    expect(second.result.current).toMatchObject({ status: 'error', error: 'crashed' });
  });
});
