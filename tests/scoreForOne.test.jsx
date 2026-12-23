// @vitest-environment jsdom
// A band's sheet for one player, a song without a sheet, and the page's rhythm they both stand on.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PlayAlong } from '../src/learn/PlayAlong.jsx';
import { chordPitchClasses, guitarShape, pianoKeys, soundingNotes } from '../src/learn/shapes.js';
import { eventsOf, onEveryBeat, voicesOf } from '../src/score/example.js';
import { createFollower } from '../src/score/follower.js';
import { onePlayerPart } from '../src/score/onePlayer.js';
import { readLengths, readMeters } from '../src/score/pdf/lengths.js';
import { likeName, placeByName } from '../src/score/pdf/placeParts.js';
import { readTuning } from '../src/score/pdf/readTab.js';
import { timeSystem } from '../src/score/pdf/timing.js';
import { createPitchFrames } from '../src/score/pitchFrames.js';
import { ScorePractice } from '../src/score/ScorePractice.jsx';
import { ScoreSheet } from '../src/score/ScoreSheet.jsx';
import { heardChart, songScore } from '../src/score/songScore.js';
import { choicesOf, useScorePractice } from '../src/score/useScorePractice.js';
import { CHEAP_PHONE } from '../src/sound/eval/degrade.js';
import { playNotes } from '../src/sound/eval/playedNotes.js';
import { strumGuitar } from '../src/sound/eval/pluckedStrings.js';

afterEach(cleanup);
beforeEach(() => localStorage.clear());

const LETTERS = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'];
const STEPS = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const SHARP = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
const noteOf = (midi, beats = 1, staff = 0) => ({ midi, diatonic: 7 * (Math.floor(midi / 12) - 1) + STEPS[midi % 12], letter: LETTERS[midi % 12], alter: SHARP[midi % 12], staff, beats });
const treble = { sign: 'G', base: 30 };
const bass = { sign: 'F', base: 18 };
const BARS = 4;
const measures = Array.from({ length: BARS }, (_, i) => ({ beat: i * 4, label: String(i + 1) }));
/** midis: one for each beat, or null for a rest, or several at once. */
const partOf = (name, midis, clefs = [treble]) => ({ name, clefs, measures, chords: [], steps: midis.flatMap((midi, beat) => (midi === null ? [] : [{ beat, measure: Math.floor(beat / 4), notes: [midi].flat().map((one) => noteOf(one)) }])) });
const rest = (count) => new Array(count).fill(null);
const band = () => ({ title: 'Band', parts: [
  partOf('Bass', [36, 36, 36, 36, 41, 41, 41, 41, 43, 43, 43, 43, 36, 36, 36, 36], [bass]),
  partOf('Vocal', [...rest(8), 79, 77, 76, 74, 72, 76, 79, 84]),
  partOf('Flute', [72, 74, 76, 79, 81, 79, 77, 76, ...rest(8)]),
  partOf('Piano', [[60, 64, 67], ...rest(3), [60, 65, 69], ...rest(3), [62, 67, 71], ...rest(3), [60, 64, 67], ...rest(3)]),
] });

describe('a score for several, for one player', () => {
  test('the tune goes from part to part, where a guitar can play it, with the chords of everybody', () => {
    const one = onePlayerPart(band());
    expect(one.from).toEqual([1, 2]); // the voice; the flute where the voice rests
    expect(one.steps).toHaveLength(16);
    expect(one.steps.every(({ notes: [{ midi }] }) => midi >= 40 && midi <= 79)).toBe(true);
    expect(one.steps.slice(0, 4).map(({ notes: [{ midi }] }) => (midi - one.steps[0].notes[0].midi))).toEqual([0, 2, 4, 7]); // moved by whole octaves
    expect(one.steps[0].notes[0].midi % 12).toBe(0);
    expect(one.chords.map(({ beat, chord }) => `${beat}:${chord.root}${chord.quality}`)).toEqual(['0:0major', '4:5major', '8:7major', '12:0major']);
  });

  test('nothing is made for one part alone, and printed names are used as they sound', () => {
    expect(onePlayerPart({ parts: [band().parts[1]] })).toBeNull();
    const score = band();
    const trumpet = { ...partOf('Trumpet', score.parts[2].steps.map(({ notes }) => notes[0].midi)), chords: [2, 7, 9, 2].map((root, i) => ({ beat: i * 4, chord: { root, quality: 'major' } })) };
    const one = onePlayerPart({ ...score, isPrinted: true, parts: [score.parts[0], score.parts[1], trumpet] });
    expect(one.isNamed).toBe(true);
    expect(one.chords.map(({ chord }) => chord.root)).toEqual([0, 5, 7, 0]); // a trumpet’s D sounds as C
  });

  test('it comes first among the choices and in the example, with the instruments after it', () => {
    const score = band();
    const [one, ...others] = choicesOf(score);
    expect([one.id, one.index, ...others.map(({ index }) => index)]).toEqual(['one', -1, 0, 1, 2, 3]);
    expect(voicesOf(score, one).map(({ index }) => index)).toEqual([-1, 0, 1, 2, 3]);
    const events = eventsOf(score, [one], { choice: one, shift: 0, instrument: 'guitar' });
    expect(events).toHaveLength(16);
    expect(events[0]).toMatchObject({ beat: 0, sound: 'plucked', midis: [one.part.steps[0].notes[0].midi] });
  });
});

describe('a song without a sheet', () => {
  const am = { root: 9, quality: 'minor' };
  const f = { root: 5, quality: 'major' };
  const chart = { key: { tonic: 0, mode: 'major', label: 'C major' }, beatSeconds: 0.5, segments: [{ ...am, start: 1, end: 3 }, { ...f, start: 3, end: 3.1 }, { root: 11, quality: 'minor', kind: 'dim', start: 3.1, end: 5 }, { ...f, start: 5, end: 7 }, { ...am, start: 7, end: 9 }] };

  test('every chord is a step with a beat of its own, in groups of four', () => {
    const score = songScore(chart, 'Song');
    const [part] = score.parts;
    expect(score).toMatchObject({ title: 'Song', isSong: true, tempo: 120 });
    expect(part.steps.map(({ beat }) => beat)).toEqual([0, 4, 5, 8, 12]);
    expect(part.steps.map(({ measure }) => measure)).toEqual([0, 0, 0, 0, 1]);
    expect(part.steps[0].notes.map(({ letter }) => letter)).toEqual(['A', 'C', 'E']);
    expect(part.chords[2].chord).toEqual({ root: 11, quality: 'minor', kind: 'dim' });
    expect(songScore({ ...chart, segments: chart.segments.slice(0, 1) }, '')).toBeNull();
    expect(songScore(null, '')).toBeNull();
  });

  test('chords heard live become the same, with or without a pulse', () => {
    const changes = [{ time: 2, ...am }, { time: 4, ...f }, { time: 6, ...am }];
    expect(songScore(heardChart(changes, { bpm: 60 }), '').parts[0].steps.map(({ beat }) => beat)).toEqual([0, 2, 4]);
    expect(songScore(heardChart(changes), '').tempo).toBe(120);
  });

  test('the example strums on every beat', () => {
    expect(onEveryBeat([{ beat: 0, beats: 3, midis: [40] }, { beat: 3, beats: 0.5, midis: [45] }]).map(({ beat }) => beat)).toEqual([0, 1, 2, 3]);
  });

  test.each([['clean', (sound) => sound], ['a cheap phone', (sound) => CHEAP_PHONE.apply(sound, 48000)]])('strumming a chord several times is right, and another chord does not count (%s)', (_, through) => {
    const steps = songScore({ segments: [{ ...am, start: 0, end: 2 }, { ...f, start: 2, end: 4 }, { ...am, start: 4, end: 6 }] }, '').parts[0].steps.map((step, i) => ({ ...step, chord: chordPitchClasses(i % 2 ? f : am) }));
    const play = (chords) => {
      const follower = createFollower(steps);
      createPitchFrames(48000).push(through(strumGuitar(chords.map((chord, i) => ({ at: 0.5 + i * 0.8, midis: soundingNotes(guitarShape(chord).frets) })), 48000))).forEach(follower.hear);
      return follower.get();
    };
    expect(play([am, am, am, f])).toMatchObject({ index: 2, missed: [] });
    expect(play([f, f])).toMatchObject({ index: 0, missed: [0] });
  });
});

describe('the rhythm of a page', () => {
  const columnAt = (x, beats, way = null) => ({ x, notes: [{ staffIndex: 0, diatonic: 30, beats, lengths: [{ way, beats }] }] });

  test('all parts of a system share one clock', () => {
    const upper = { bars: [100], columns: [columnAt(10, 1.5), columnAt(40, 0.5), columnAt(60, 2), columnAt(110, 4)], meters: [{ x: 5, beats: 4 }] };
    const lower = { bars: [100], columns: [columnAt(10, 2), columnAt(60, 1), columnAt(80, 1)], rests: [{ x: 120, staffIndex: 0, way: null, beats: 'bar' }] };
    const bars = timeSystem([upper, lower]);
    expect(upper.columns.map(({ beat, bar }) => [bar, beat])).toEqual([[0, 0], [0, 1.5], [0, 2], [1, 0]]);
    expect(lower.columns.map(({ beat }) => beat)).toEqual([0, 2, 3]);
    expect(bars.map(({ length }) => length)).toEqual([4, 4]);
  });

  test('threes that are not marked are found by the length of the bar', () => {
    const part = { bars: [], columns: [0, 1, 2, 3, 4, 5].map((i) => columnAt(10 + i * 10, 0.5)), meters: [{ x: 1, beats: 2 }] };
    timeSystem([part]);
    expect(part.columns.map(({ beat }) => Number(beat.toFixed(2)))).toEqual([0, 0.33, 0.67, 1, 1.33, 1.67]);
  });

  test('a long bass under an inner line with the same stems does not hold it up', () => {
    const at = (x, lengths) => ({ x, notes: lengths.map(([way, beats]) => ({ staffIndex: 0, diatonic: 30, beats, lengths: [{ way, beats }] })) });
    const part = { bars: [], meters: [{ x: 1, beats: 3 }], columns: [at(10, [['down', 3], ['up', 0.5]]), at(20, [['up', 0.5]]), at(30, [['up', 0.5]]), at(40, [['up', 1.5], ['down', 0.5]]), at(50, [['down', 0.5]]), at(60, [['down', 0.5]])] };
    timeSystem([part]);
    expect(part.columns.map(({ beat }) => beat)).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
  });

  test('time signatures are read, a flag halves a note and a dot makes it longer', () => {
    const staff = { left: 0, right: 200, top: 0, bottom: 40, space: 10 };
    const sign = (code, left, top, width, height) => ({ code, bounds: { left, right: left + width, top, bottom: top + height, width, height } });
    expect(readMeters([sign(0xe086, 20, 0, 12, 20), sign(0xe088, 20, 20, 12, 20)], staff)).toEqual([{ x: 20, beats: 3 }]);
    expect(readMeters([sign(0xe08a, 20, 10, 16, 20)], staff)).toEqual([{ x: 20, beats: 4 }]);
    const column = { notes: [{ x: 50, y: 20, left: 44, right: 56, beats: 2, staffIndex: 0 }] };
    readLengths({ shapes: [], lines: [], texts: [] }, [staff], [column], () => false, []);
    expect(column.notes[0].beats).toBe(2);
  });

  test('a system without a resting part, and with short names, keeps its parts in place', () => {
    const line = (label, clef = treble) => ({ label, clefs: [clef], columns: [], bars: [] });
    expect(likeName('Vln. I', 'Violin I')).toBeGreaterThan(likeName('Vln. I', 'Viola'));
    const [, second] = placeByName([[line('Flute'), line('Violin I'), line('Violin II'), line('Cello', bass)], [line('Vln. II'), line('Vc.', bass)]]);
    expect(second.map((part) => part?.label ?? null)).toEqual([null, null, 'Vln. II', 'Vc.']);
  });

  test('a printed tuning and capo move the tablature', () => {
    expect(readTuning([{ text: 'Tuning D-A-D-G-B-D, Capo 4th fret' }])).toEqual({ tuning: [38, 45, 50, 55, 59, 62], capo: 4 });
    expect(readTuning([{ text: 'Capo III' }])).toEqual({ tuning: null, capo: 3 });
    expect(readTuning([{ text: 'Allegro' }])).toBeNull();
  });
});

describe('the screens', () => {
  let practice;
  const onOther = vi.fn();
  function Page() {
    practice = useScorePractice();
    return practice.score ? <ScorePractice key={practice.id} practice={practice} isListening onOther={onOther} /> : null;
  }
  const press = (name, role = 'button') => fireEvent.click(screen.getByRole(role, { name }));

  test('a band’s score asks once who plays, and one part keeps the chords of everybody', () => {
    render(<Page />);
    act(() => practice.open(band()));
    expect(screen.getByRole('dialog', { name: 'What do you play?' })).toBeTruthy();
    press(/For one player/);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(practice.choice.id).toBe('one');
    const roots = practice.chords.map(({ chord }) => chord.root);
    act(() => practice.choose('0:'));
    expect(practice.chords.map(({ chord }) => chord.root)).toEqual(roots); // a bass line alone would say little
    act(() => practice.open(band()));
    press('Flute');
    expect(practice.choice.part.name).toBe('Flute');
  });

  test('closing the question takes the version for one player; a score for one is not asked about', () => {
    render(<Page />);
    act(() => practice.open(band()));
    press('Close');
    expect(practice.choice.id).toBe('one');
    act(() => practice.open({ title: 'Alone', parts: [band().parts[1]] }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('a song shows its chords, not notes, and ends with the chords to play again', () => {
    const { container } = render(<Page />);
    act(() => practice.open(songScore({ segments: [9, 5, 0, 7, 9].map((root, i) => ({ root, quality: root === 9 ? 'minor' : 'major', start: i * 2, end: i * 2 + 2 })) }, 'My song')));
    expect(container.querySelector('.note-tile.is-chord').textContent).toBe('Am');
    expect(container.querySelector('.score-status').textContent).toBe('Strum this chord');
    expect(container.querySelector('.is-title').textContent).toBe('My song');
    expect(screen.queryByRole('radio', { name: 'Notes' })).toBeNull();
    expect(container.querySelector('.song-lane [data-state="now"]').textContent).toBe('Am');
    press('Skip');
    press('Skip');
    press('Back a chord');
    expect(container.querySelector('.note-tile').textContent).toBe('F');
    press('More');
    expect(screen.queryByText('Find the note')).toBeNull();
    press('Close');
    for (let i = 0; i < 4; i += 1) press('Skip');
    press('Am F C G');
    expect(practice.follower.get().index).toBe(0);
  });

  test('Play offers the practice as soon as there are chords, and the picker takes a recording', () => {
    const onPractise = vi.fn();
    const changes = [9, 5, 0, 7].map((root, i) => ({ id: i + 1, root, quality: 'major', time: i * 2, label: 'x', color: '#fff' }));
    const show = (list) => <PlayAlong harmony={{ changes: list, key: null, bpm: 120, count: 0, beats: [] }} isListening chart={{ status: 'idle' }} player={null} match={null} onPractise={onPractise} />;
    const { rerender } = render(show([]));
    expect(screen.getByRole('button', { name: 'Practise the chords' }).disabled).toBe(true);
    rerender(show(changes));
    press('Practise the chords');
    expect(onPractise.mock.calls[0][0].segments).toHaveLength(4);
    cleanup();
    const onRecording = vi.fn();
    const { container } = render(<ScoreSheet onOpen={vi.fn()} onRecording={onRecording} onClose={vi.fn()} />);
    const song = new File(['x'], 'song.mp3', { type: 'audio/mpeg' });
    fireEvent.change(container.querySelector('input[accept="audio/*"]'), { target: { files: [song] } });
    expect(onRecording).toHaveBeenCalledWith(song);
  });
});

describe('a song practised on a piano', () => {
  const RATE = 48000;
  const CHORDS = [{ root: 9, quality: 'minor' }, { root: 5, quality: 'major' }, { root: 0, quality: 'major' }, { root: 7, quality: 'major' }];
  const stepsOfSong = () => {
    const { parts: [part] } = songScore({ segments: CHORDS.map((chord, i) => ({ ...chord, start: i * 2, end: i * 2 + 2 })), key: null, beatSeconds: 0.5 }, 'Song');
    return part.steps.map((step, i) => ({ ...step, chord: chordPitchClasses(CHORDS[i]) }));
  };
  const hearPiano = (follower, chords) => {
    const sound = playNotes(chords.map((chord, i) => ({ at: 0.5 + i * 0.7, length: 0.65, midis: pianoKeys(chord) })), RATE, 'piano');
    createPitchFrames(RATE, { isPiano: true }).push(CHEAP_PHONE.apply(sound, RATE)).forEach(follower.hear);
    return follower.get();
  };

  test('is followed through a phone, each chord played twice', () => {
    expect(hearPiano(createFollower(stepsOfSong()), CHORDS.flatMap((chord) => [chord, chord]))).toMatchObject({ isDone: true, missed: [] });
  });

  test('does not move on for another chord of the song', () => {
    expect(hearPiano(createFollower(stepsOfSong()), [CHORDS[1], CHORDS[1], CHORDS[1]]).index).toBe(0);
  });
});
