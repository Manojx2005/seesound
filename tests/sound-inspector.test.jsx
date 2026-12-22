// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SoundInspector, qualityMessages } from '../src/components/inspector/SoundInspector.jsx';
import { FileAnalysis } from '../src/components/inspector/FileAnalysis.jsx';
import { createReview, recordVerdict } from '../src/sound/review.js';
import { toLensFrame } from '../src/sound/lensFrame.js';

afterEach(cleanup);

it('offers full-file analysis and renders piano and pedal timing', () => {
  const analyze = vi.fn();
  const results = { piano: { seconds: 20, inferenceMs: 650, notes: [{ midi: 60, t0: 500, t1: 1700 }],
    pedal: [{ t0: 1000, t1: 2200 }] }, beats: { beats: [1, 2], downbeats: [1] } };
  render(<FileAnalysis analysis={{ enabled: true, analyze, results }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Write out a solo piano recording' }));
  fireEvent.click(screen.getByRole('button', { name: 'Find the beats and bar lines' }));
  expect(analyze.mock.calls).toEqual([['piano'], ['beats']]);
  expect(screen.getByRole('img', { name: /sustain pedal intervals.*1.0–2.2/i })).toBeTruthy();
  expect(screen.getByText(/Beats 2 · Downbeats 1/)).toBeTruthy();
});

it('opens collapsed, compares a reference, freezes by key and records a correction', () => {
  const measure = (raw) => [{ clip: 'reference/a4-440', elapsed: 2.25, frame: toLensFrame(2000, {
    'level.rms': { raw },
    'tuning.offsetCents': { raw: 0.2, conf: 0.89 },
  }) }];
  let history = measure(-17);
  let notify;
  const store = { snapshot: () => history, subscribe: (listener) => { notify = listener; return () => {}; } };
  const stop = vi.fn();
  const playReference = vi.fn();
  const save = vi.fn();
  render(<SoundInspector lens={{ store, playReference }} stopLive={stop} saveReview={save} />);
  expect(screen.queryByText('Signal level')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Sound details' }));
  // Every group is one click away, DSP and model rows alike.
  const rows = { Tone: 'Spectral brightness', Harmony: 'Chord', Rhythm: 'Tempo', Emotion: 'Happy music', Instruments: 'Acoustic guitar', Voice: 'Singing' };
  for (const [group, label] of Object.entries(rows)) {
    fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + group) }));
    expect(screen.getByText(label, { exact: true })).toBeTruthy();
  }
  fireEvent.change(screen.getByLabelText('Reference clip'), { target: { value: 'reference/a4-440' } });
  fireEvent.click(screen.getByRole('button', { name: 'Play reference' }));
  expect(stop).toHaveBeenCalledOnce();
  expect(playReference.mock.calls[0][0].id).toBe('reference/a4-440');
  fireEvent.click(screen.getByRole('button', { name: /^Pitch/ }));
  expect(screen.getByText(/Expected 0 cents/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /^Loudness/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  fireEvent.change(screen.getByLabelText('Reviewer role'), { target: { value: 'audio-engineer' } });
  fireEvent.keyDown(screen.getByRole('region', { name: 'Sound inspector' }), { key: 'm' });
  expect(screen.getByRole('button', { name: 'Resume live' })).toBeTruthy();
  history = measure(-11);
  notify();
  expect(screen.getByText('−17 dBFS')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Signal level — Wrong' }));
  fireEvent.change(screen.getByLabelText('Signal level correction'), { target: { value: '−18 dBFS' } });
  fireEvent.click(screen.getByRole('button', { name: 'Export review' }));
  expect(save.mock.calls[0][0]).toMatchObject({
    version: 1, app: 'seesound', role: 'audio-engineer',
    verdicts: [{ clip: 'reference/a4-440', t: 2.25, param: 'level.rms', shown: -17,
      verdict: 'wrong', correction: '−18 dBFS', comment: '' }],
  });
});

it('replaces verdicts only for the same clip and moment', () => {
  const entry = { clip: 'live', t: 1, param: 'level.rms', shown: -12, verdict: 'correct' };
  const saved = recordVerdict([], entry);
  const review = createReview('musician', recordVerdict(saved, { ...entry, verdict: 'unsure' }), new Date(2026, 11, 9));
  expect(review).toEqual({ version: 1, app: 'seesound', role: 'musician', date: '2026-12-09',
    verdicts: [{ ...entry, verdict: 'unsure', correction: '', comment: '' }] });
});

it('displays clipping, fallback and uncertainty for the displayed reading', () => {
  const history = [{ clip: 'live', elapsed: 1, clipped: true, noteSource: 'spectral',
    frame: toLensFrame(1000, {
      'rhythm.tempo': { raw: { bpm: 120, uncertain: true } },
      'pitch.classes[12]': { raw: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], conf: .8 },
    }) }];
  const store = { snapshot: () => history, subscribe: () => () => {} };
  render(<SoundInspector inline lens={{ store }} stopLive={vi.fn()} />);
  const quality = screen.getByRole('list', { name: 'Reading quality' });
  expect(quality.textContent).toMatch(/clipping.*spectral estimate.*Tempo is uncertain.*No clear chord/);
});

it('holds a quality warning briefly so it does not blink, and keeps its line when there is none', () => {
  const entry = (time, uncertain) => ({ clip: 'live', elapsed: time / 1000,
    frame: toLensFrame(time, { 'rhythm.tempo': { raw: { bpm: 120, uncertain } } }) });
  expect(qualityMessages([entry(1000, true), entry(2000, false)])).toEqual(['quality.tempo']);
  expect(qualityMessages([entry(1000, true), entry(3000, false)])).toEqual([]);
  expect(qualityMessages([])).toEqual([]);
  const quiet = [entry(1000, false)];
  const store = { snapshot: () => quiet, subscribe: () => () => {} };
  render(<SoundInspector inline lens={{ store }} stopLive={vi.fn()} />);
  expect(screen.getByRole('list', { name: 'Reading quality' }).children).toHaveLength(0);
});

it('keeps review buttons in place, disabled, while a row has no reading', () => {
  const history = [{ clip: 'live', elapsed: 1, frame: toLensFrame(1000) }];
  const store = { snapshot: () => history, subscribe: () => () => {} };
  render(<SoundInspector inline lens={{ store }} stopLive={vi.fn()} />); // inline starts in review mode
  const buttons = screen.getAllByRole('button', { name: /— Correct$/ });
  expect(buttons.length).toBeGreaterThan(0);
  expect(buttons.every((button) => button.disabled)).toBe(true);
});

it('renders note history and switches from both names to fixed-do katakana', () => {
  const frame = toLensFrame(1000);
  const note = { id: 'n1', midi: 61, t0: 500, t1: 900,
    name: { letter: 'D♭4', fixedDo: 'レ♭4', fixedDoLatin: 'Re♭4', movableDo: 'Do' } };
  const history = [{ clip: 'live', elapsed: 1, frame, noteSource: 'basic-pitch', noteHistory: [note] }];
  const store = { snapshot: () => history, subscribe: () => () => {} };
  render(<SoundInspector lens={{ store }} stopLive={vi.fn()} saveReview={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Sound details' }));
  fireEvent.click(screen.getByRole('button', { name: /^Notes/ }));
  expect(screen.getByRole('img', { name: /Ten-second note roll.*D♭4 \/ レ♭4/ })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Note labels'), { target: { value: 'fixedDo' } });
  expect(screen.getByRole('img', { name: 'Ten-second note roll. レ♭4' })).toBeTruthy();
});

it('shows the chord, key clarity and one labelled tile per resolved beat', () => {
  const readings = (time, label, root) => toLensFrame(1000 * time, {
    'rhythm.beat': { raw: { time: Math.floor(time * 2) / 2 } },
    'harmony.chord': { raw: { root, quality: 'maj7', label } },
    'harmony.key': { raw: { tonic: 0, mode: 'major', label: 'C major' } },
    'harmony.keyClarity': { raw: .72 },
  });
  const history = [[.94, 'G7', 7], [1.04, 'Cmaj7/E', 0], [1.16, 'Cmaj7/E', 0], [1.62, 'Cmaj7/E', 0]]
    .map(([elapsed, label, root]) => ({ clip: 'live', elapsed, frame: readings(elapsed, label, root) }));
  const store = { snapshot: () => history, subscribe: () => () => {} };
  render(<SoundInspector lens={{ store }} stopLive={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Sound details' }));
  const strip = screen.getByRole('list', { name: 'Recent chords by beat' });
  expect(strip.children).toHaveLength(2);
  expect(screen.getByRole('listitem', { name: '1.00 seconds, Cmaj7/E' })).toBeTruthy();
  expect(screen.getByRole('listitem', { name: '1.00 seconds, Cmaj7/E' }).style.getPropertyValue('--c')).toMatch(/^#/); // a block of its colour
  expect(screen.getByText('0.72')).toBeTruthy();
});

it('shows the emotion plane, trail, top descriptors and freezes cleanly', () => {
  const readings = (time, valence, arousal, warm, bright) => toLensFrame(1000 * time, {
    'affect.valence': { raw: valence, conf: .82 },
    'affect.arousal': { raw: arousal, conf: .85 },
    'descriptor.warm': { raw: warm, conf: .5 },
    'descriptor.bright': { raw: bright, conf: .5 },
    'descriptor.smooth': { raw: .31, conf: .5 },
    'descriptor.airy': { raw: .12, conf: .5 },
  });
  let history = [
    { clip: 'live', elapsed: .5, frame: readings(.5, -.2, -.1, .4, .2) },
    { clip: 'live', elapsed: 1.5, frame: readings(1.5, .64, .48, .75, .52) },
  ];
  let notify;
  const store = { snapshot: () => history, subscribe: (listener) => { notify = listener; return () => {}; } };
  render(<SoundInspector lens={{ store }} stopLive={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Sound details' }));
  fireEvent.click(screen.getByRole('button', { name: /^Emotion/ }));
  expect(screen.getByText('Bright / energetic')).toBeTruthy();
  expect(screen.getByText('CLAP head')).toBeTruthy();
  expect(screen.getByRole('img', { name: /Valence \+0\.22, arousal \+0\.19, Bright \/ energetic, 2 trail points/ })).toBeTruthy();
  expect(screen.getByText('Warm +0.75')).toBeTruthy();
  expect(screen.getByText('Bright +0.52')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Freeze' }));
  history = [{ clip: 'live', elapsed: 2.5, frame: readings(2.5, -.5, -.5, .1, .1) }];
  notify();
  expect(screen.getByText('Bright / energetic')).toBeTruthy();
});
