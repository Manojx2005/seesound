// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { readMusicXml } from '../src/score/musicxml.js';
import { flagsOf } from '../src/score/staffLayout.js';
import { sampleScore } from '../src/score/sampleScore.js';
import { edit, emptyDraft, midiOf, noteOf, piecesOf, scoreOf, startEditing } from '../src/score/write/draft.js';
import { layoutPage, markOf, pressed } from '../src/score/write/pageLayout.js';
import { SheetWriter } from '../src/score/write/SheetWriter.jsx';
import { toMusicXml } from '../src/score/write/toMusicXml.js';
import { setLang } from '../src/ui/i18n/index.js';

const sound = vi.hoisted(() => ({ sound: vi.fn(), play: vi.fn(), stop: vi.fn(), close: vi.fn() }));
vi.mock('../src/score/example.js', async (original) => ({ ...(await original()), createExample: () => sound }));
const keepOwn = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../src/score/keptScores.js', () => ({ keepOwn }));

const play = (state, ...actions) => actions.reduce(edit, state);
const key = (midi, beats = 1, more = {}) => ({ type: 'note', note: noteOf(midi, more.isFlat), beats, ...more });
const written = (...actions) => play(startEditing(emptyDraft('Mine')), ...actions);
const midis = ({ draft }) => draft.items.map(({ notes }) => notes.map(midiOf));

test('every key becomes the note it sounds, as a sharp or a flat', () => {
  for (let midi = 24; midi <= 96; midi += 1) expect([midiOf(noteOf(midi)), midiOf(noteOf(midi, true))]).toEqual([midi, midi]);
  expect(noteOf(60)).toEqual({ diatonic: 28, alter: 0 });
  expect([noteOf(61), noteOf(61, true)]).toEqual([{ diatonic: 28, alter: 1 }, { diatonic: 29, alter: -1 }]);
});

test('a tune written here is the same score as the sample that comes with the app', () => {
  const sample = sampleScore('Mine');
  const actions = sample.parts[0].steps.map(({ notes: [note] }) => key(note.midi, note.beats));
  expect(scoreOf(written(...actions).draft)).toEqual({ ...sample, isPrinted: false });
});

test('a rest is time without a step, and a note over a bar line is two tied pieces but one step', () => {
  const { draft } = written(key(60, 3), { type: 'rest', beats: 0.5 }, key(62, 2), key(64, 1));
  expect(piecesOf(draft).map(({ bar, at, beats, isEnd, isStart }) => [bar, at, beats, isEnd, isStart])).toEqual([
    [0, 0, 3, false, false], [0, 3, 0.5, false, false], [0, 3.5, 0.5, false, true], [1, 0, 1.5, true, false], [1, 1.5, 1, false, false],
  ]);
  expect(scoreOf(draft).parts[0].steps.map(({ beat, measure, notes }) => [beat, measure, notes[0].beats])).toEqual([[0, 0, 3], [3.5, 0, 2], [5.5, 1, 1]]);
});

test('notes are put in, changed, stacked, removed and brought back', () => {
  let state = written(key(60), key(64));
  state = play(state, { type: 'place', at: 1 }, key(62));
  expect([midis(state), state.at]).toEqual([[[60], [62], [64]], 2]);
  state = play(state, { type: 'choose', at: 0 }, key(59), { type: 'beats', beats: 2 }, key(65, 1, { isTogether: true }));
  expect([midis(state)[0], state.draft.items[0].beats]).toEqual([[59, 65], 2]);
  state = play(state, key(65, 1, { isTogether: true })); // pressed again: it goes
  expect(midis(state)[0]).toEqual([59]);
  state = play(state, key(59, 1, { isTogether: true })); // the last one stays
  expect(midis(state)[0]).toEqual([59]);
  state = play(state, { type: 'remove' });
  expect([midis(state), state.at, state.isOn]).toEqual([[[62], [64]], 0, false]);
  expect(midis(play(state, { type: 'remove' }))).toEqual([[62], [64]]); // nothing before the first
  expect(midis(play(state, { type: 'undo' }))).toEqual([[59], [62], [64]]);
  const all = Array.from({ length: 20 }, () => ({ type: 'undo' }));
  expect(midis(play(state, ...all))).toEqual([]);
});

test('the arrows visit every note and every gap, and undo leaves the title alone', () => {
  let state = written(key(60), key(62));
  const seen = [];
  for (let i = 0; i < 5; i += 1) { state = play(state, { type: 'move', by: -1 }); seen.push([state.at, state.isOn]); }
  expect(seen).toEqual([[1, true], [1, false], [0, true], [0, false], [0, false]]);
  state = play(state, { type: 'title', title: 'New' }, { type: 'undo' });
  expect([state.draft.title, state.draft.items.length]).toEqual(['New', 1]);
});

test('the file it is saved as reads back as the same music', () => {
  const { draft } = written(key(60, 1.5), key(61, 0.5, { isFlat: true }), key(66, 0.25), { type: 'rest', beats: 0.75 }, key(67, 3), key(48, 0.375), key(52, 1, { isTogether: true }), { type: 'title', title: 'A & <B>' });
  const read = readMusicXml(toMusicXml(draft));
  const own = scoreOf(draft);
  expect(read.title).toBe('A & <B>');
  const plain = ({ steps }) => steps.map(({ beat, measure, notes }) => ({ beat, measure, notes: notes.map(({ midi, letter, alter, beats }) => ({ midi, letter, alter, beats })) }));
  expect(plain(read.parts[0])).toEqual(plain(own.parts[0]));
  expect(read.parts[0].clefs).toEqual(own.parts[0].clefs);
});

test('notes shorter than a quarter have flags, dotted ones and triplets too', () => {
  expect([4, 1, 2 / 3, 0.75, 0.5, 1 / 3, 0.375, 0.25, 0.125, undefined].map(flagsOf)).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 3, 0]);
});

test('every note stays on the page, whatever its width, and a press finds it again', () => {
  const actions = Array.from({ length: 60 }, (_, i) => (i % 7 === 6 ? { type: 'rest', beats: 0.5 } : key(48 + (i * 5) % 37, [0.25, 0.5, 1, 1.5, 3][i % 5])));
  const { draft } = written(...actions);
  for (const width of [240, 346, 900]) {
    const lines = layoutPage(draft, width);
    const items = lines.flatMap(({ pieces }) => pieces.map(({ item }) => item));
    expect(new Set(items).size).toBe(60);
    for (const line of lines) {
      line.pieces.forEach((piece, i) => {
        expect(piece.x).toBeLessThan(width);
        if (i) expect(piece.x).toBeGreaterThan(line.pieces[i - 1].x);
        expect(pressed(line, piece.x, 60)).toEqual({ type: 'choose', at: piece.item });
      });
    }
    expect(markOf(lines, { at: 60, isOn: false })).toEqual({ line: lines.length - 1, x: lines.at(-1).place });
  }
});

describe('the writing page', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); setLang('en'); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });
  const open = (draft = emptyDraft('')) => {
    const calls = { onChange: vi.fn(), onPractise: vi.fn(), onClose: vi.fn() };
    render(<SheetWriter start={{ id: 'own:1', draft }} {...calls} />);
    return { ...calls, page: () => calls.onChange.mock.lastCall[0] };
  };
  const button = (name) => screen.getByRole('button', { name });

  test('keys write, sound and are kept, and the sheet is practised under its name', () => {
    const { page, onPractise } = open();
    expect(button('Practise').disabled).toBe(true);
    fireEvent.click(button('G Sol'));
    fireEvent.click(screen.getByRole('radio', { name: 'Half note' }));
    fireEvent.click(button('A La'));
    expect(page().items.map(({ beats, notes }) => [beats, midiOf(notes[0])])).toEqual([[1, 67], [2, 69]]);
    expect(sound.sound.mock.calls.map(([, midi]) => midi)).toEqual([67, 69]);
    act(() => vi.advanceTimersByTime(500));
    expect(keepOwn).toHaveBeenLastCalledWith('own:1', page());
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Walk' } });
    fireEvent.click(button('Practise'));
    expect(onPractise.mock.lastCall[0]).toMatchObject({ title: 'Walk', items: page().items });
  });

  test('it is written from a computer’s keyboard, but not while the name is typed', () => {
    const { page } = open();
    const type = (...keys) => keys.forEach((one) => fireEvent.keyDown(document.body, { key: one }));
    type('c', '4', 'd', 'r', '.', 'e', 'Backspace');
    expect(page().items.map(({ beats, notes }) => [beats, ...notes.map(midiOf)])).toEqual([[1, 60], [0.5, 62], [0.5]]);
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(page().items).toHaveLength(4);
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'g' });
    expect(page().items).toHaveLength(4);
  });

  test('a sheet that was only looked at is not kept again', () => {
    open(written(key(60)).draft);
    cleanup();
    act(() => vi.advanceTimersByTime(1000));
    expect(keepOwn).not.toHaveBeenCalled();
  });
});
