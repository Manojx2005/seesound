// @vitest-environment jsdom
// Playing from one's own score: reading the file, following the player, and what the screen says.
import AdmZip from 'adm-zip';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { CHEAP_PHONE } from '../src/sound/eval/degrade.js';
import { playNotes } from '../src/sound/eval/playedNotes.js';
import { ScorePractice, writtenShift } from '../src/score/ScorePractice.jsx';
import { ScoreSheet } from '../src/score/ScoreSheet.jsx';
import { createFollower } from '../src/score/follower.js';
import { isPresent, strangeNote } from '../src/score/noteCheck.js';
import { createPitchFrames } from '../src/score/pitchFrames.js';
import { readScore, stepsOf } from '../src/score/readScore.js';
import { sampleScore } from '../src/score/sampleScore.js';
import { layoutStaff } from '../src/score/staffLayout.js';
import { useScorePractice } from '../src/score/useScorePractice.js';

afterEach(cleanup);

const pitch = (step, octave, alter) => `<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`;
const note = (inner, duration = 2, more = '') => `<note>${inner}<duration>${duration}</duration>${more}</note>`;
const wrap = (measures, attributes = '') => `<?xml version="1.0"?><!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0"><work><work-title>Test piece</work-title></work><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
<part id="P1">${measures.map((m, i) => `<measure number="${i + 1}">${i === 0 ? `<attributes><divisions>2</divisions>${attributes}</attributes>` : ''}${m}</measure>`).join('')}</part></score-partwise>`;
const fileOf = (content, name) => new File([content], name);
const midisOf = (steps) => steps.map(({ notes }) => notes.map(({ midi }) => midi));

describe('reading MusicXML', () => {
  test('keeps chords together and ties as one note, and leaves out rests and grace notes', async () => {
    const xml = wrap([
      note(pitch('C', 4)) + note('<chord/>' + pitch('E', 4)) + note('<rest/>') + `<note><grace/>${pitch('A', 4)}</note>` + note(pitch('F', 4, 1), 4, '<tie type="start"/>'),
      note(pitch('F', 4, 1), 2, '<tie type="stop"/>') + note(pitch('B', 4, -1)),
    ]);
    const { title, parts: [part] } = await readScore([fileOf(xml, 'x.musicxml')]);
    expect(title).toBe('Test piece');
    expect(midisOf(part.steps)).toEqual([[60, 64], [66], [70]]);
    expect(part.steps.map(({ beat, measure }) => [beat, measure])).toEqual([[0, 0], [2, 0], [5, 1]]);
    expect(part.steps[1].notes[0]).toMatchObject({ letter: 'F', alter: 1, beats: 3 });
  });

  test('puts two hands on two staves, playable together or apart', async () => {
    const xml = wrap([note(pitch('G', 4), 4, '<staff>1</staff>') + '<backup><duration>4</duration></backup>' + note(pitch('C', 3), 2, '<staff>2</staff>') + note(pitch('E', 3), 2, '<staff>2</staff>')],
      '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>');
    const { parts: [part] } = await readScore([fileOf(xml, 'x.xml')]);
    expect(part.clefs.map(({ sign }) => sign)).toEqual(['G', 'F']);
    expect(midisOf(stepsOf(part))).toEqual([[67, 48], [52]]);
    expect(midisOf(stepsOf(part, 0))).toEqual([[67]]);
    expect(midisOf(stepsOf(part, 1))).toEqual([[48], [52]]);
  });

  test('a clarinet in B flat sounds lower than it is written, and heard notes are named as written', async () => {
    const xml = wrap([note(pitch('D', 5))], '<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>');
    const { parts: [part] } = await readScore([fileOf(xml, 'x.xml')]);
    expect(part.steps[0].notes[0]).toMatchObject({ midi: 72, letter: 'D' });
    expect(writtenShift(part.steps[0].notes[0])).toBe(2);
  });

  test('opens a compressed score', async () => {
    const zip = new AdmZip();
    zip.addFile('META-INF/container.xml', Buffer.from('<container><rootfiles><rootfile full-path="music/a.xml"/></rootfiles></container>'));
    zip.addFile('music/a.xml', Buffer.from(wrap([note(pitch('C', 4))])));
    const { parts } = await readScore([fileOf(zip.toBuffer(), 'x.mxl')]);
    expect(midisOf(parts[0].steps)).toEqual([[60]]);
  });
});

describe('reading MIDI', () => {
  const chunk = (id, bytes) => [...Buffer.from(id), 0, 0, bytes.length >> 8, bytes.length & 255, ...bytes];
  const midiFile = (...tracks) => new Uint8Array([...chunk('MThd', [0, 1, 0, tracks.length, 0, 96]), ...tracks.flatMap((bytes) => chunk('MTrk', bytes))]);

  test('groups a chord, follows running status, counts bars and ignores drums', async () => {
    const setup = [0, 0xff, 0x58, 4, 3, 2, 24, 8, 0, 0xff, 0x59, 2, 0xff, 0, 0, 0xff, 0x2f, 0]; // 3/4, F major
    const notes = [0, 0x90, 65, 80, 2, 70, 80, 94, 65, 0, 0, 70, 0, 0x81, 0x40, 72, 80, 96, 72, 0, 0, 0x99, 38, 90, 10, 38, 0, 0, 0xff, 0x2f, 0];
    const { title, parts } = await readScore([fileOf(midiFile(setup, notes), 'waltz.mid')]);
    expect(title).toBe('waltz');
    expect(midisOf(parts[0].steps)).toEqual([[65, 70], [72]]);
    expect(parts[0].steps[0].notes[1]).toMatchObject({ letter: 'B', alter: -1 });
    expect(parts[0].steps.map(({ measure }) => measure)).toEqual([0, 1]);
  });
});

test('says why a file cannot be used', async () => {
  await expect(readScore([fileOf('hello', 'notes.txt')])).rejects.toMatchObject({ key: 'score.error.unread' });
  await expect(readScore([fileOf('PK rubbish', 'a.mxl')])).rejects.toMatchObject({ key: 'score.error.unread' });
  await expect(readScore([fileOf(wrap([note('<rest/>')]), 'a.xml')])).rejects.toMatchObject({ key: 'score.error.empty' });
});

test('the staff puts notes, ledger lines and bar lines where a reader expects them', () => {
  const [part] = sampleScore('x').parts;
  const { columns, top, height } = layoutStaff(part, part.steps);
  expect(columns[0].notes[0]).toMatchObject({ y: 10, ledgers: [10] }); // middle C: one line below
  expect(columns[2].notes[0]).toMatchObject({ y: -10, ledgers: [] }); // G on the second line
  expect(columns.filter(({ bar }) => bar !== null)).toHaveLength(11);
  expect(top + height).toBeGreaterThan(10);
});

describe('hearing notes', () => {
  const peaks = (...pitches) => pitches.map((value) => ({ pitch: value, level: 1, amplitude: 1 }));
  const tone = (midi) => peaks(...[1, 2, 3, 4, 5].map((n) => midi + 12 * Math.log2(n)));
  test('an octave too high or too low is not the note', () => {
    expect(isPresent(tone(72), 60)).toBe(false);
    expect(strangeNote(tone(72), [])).toBe(72);
    expect(strangeNote(tone(48), [60])).toBe(48);
  });
  test('a low note is heard by its overtones when the microphone loses the note itself', () => {
    const phone = tone(40).slice(1);
    expect(isPresent(phone, 40)).toBe(true);
    expect(strangeNote(phone, [])).toBe(40);
  });
});

describe('following someone playing', () => {
  const RATE = 48000;
  const follow = (wanted, played, { isPhone = false, gap = 0.45, timbre = 'piano' } = {}) => {
    const follower = createFollower(wanted.map((midis) => ({ notes: midis.map((midi) => ({ midi })) })));
    const clean = playNotes(played.map((midis, i) => ({ at: 0.2 + i * gap, length: gap * 0.9, midis })), RATE, timbre);
    const frames = createPitchFrames(RATE);
    const sound = isPhone ? CHEAP_PHONE.apply(clean, RATE) : clean;
    for (let at = 0; at < sound.length; at += 2048) frames.push(sound.subarray(at, at + 2048)).forEach(follower.hear);
    return follower;
  };
  const TUNE = [[60], [60], [67], [67], [69], [69], [67]];

  test.each([['clean', false], ['a cheap phone', true]])('right notes go through to the end, repeats too: %s', (_, isPhone) => {
    expect(follow(TUNE, TUNE, { isPhone }).get()).toMatchObject({ isDone: true, missed: [] });
    expect(follow(TUNE, TUNE, { isPhone, timbre: 'flute' }).get()).toMatchObject({ isDone: true, missed: [] });
  });

  test('one press of a repeated note counts once', () => {
    expect(follow([[60], [60], [62]], [[60]]).get()).toMatchObject({ index: 1, wrong: null });
  });

  test.each([['clean', false], ['a cheap phone', true]])('waits at a wrong note, names it, and goes on when it is put right: %s', (_, isPhone) => {
    expect(follow([[60], [64], [65]], [[60], [63]], { isPhone }).get()).toMatchObject({ index: 1, wrong: 63, missed: [1] });
    expect(follow([[60], [64], [65]], [[60], [63], [64], [65]], { isPhone }).get()).toMatchObject({ isDone: true, missed: [1] });
  });

  test.each([[55, 57], [69, 71]])('a note held while looking for the next one is no mistake, on a cheap phone too', (first, next) => {
    const held = playNotes([{ at: 0.3, length: 2.2, midis: [first] }, { at: 2.5, length: 0.5, midis: [next] }], RATE, first === 55 ? 'piano' : 'guitar');
    const follower = createFollower([first, next].map((midi) => ({ notes: [{ midi }] })));
    createPitchFrames(RATE).push(CHEAP_PHONE.apply(held, RATE)).forEach(follower.hear);
    expect(follower.get()).toMatchObject({ isDone: true, missed: [] });
  });

  test('a chord needs all its notes', () => {
    expect(follow([[60, 64, 67]], [[60, 64]]).get()).toMatchObject({ index: 0, isDone: false, heard: [60, 64] });
    expect(follow([[60, 64, 67]], [[60, 64, 67]]).get().isDone).toBe(true);
  });

  test('skipping counts as missed; going back gives another chance; silence and a new listening change nothing', () => {
    const follower = createFollower([[60], [62], [64]].map(([midi]) => ({ notes: [{ midi }] })));
    follower.skip();
    follower.skip();
    expect(follower.get()).toMatchObject({ index: 2, missed: [0, 1] });
    follower.jump(1);
    follower.resume();
    follower.hear({ time: 0.1, peaks: [], attackAt: -Infinity });
    expect(follower.get()).toMatchObject({ index: 1, missed: [0], wrong: null });
  });
});

describe('the screens', () => {
  let practice;
  function Page({ isListening = true }) {
    practice = useScorePractice();
    return practice.score ? <ScorePractice key={practice.id} practice={practice} isListening={isListening} onOther={vi.fn()} /> : null;
  }

  test('shows the note, takes skips, and ends with the bars to play again', () => {
    const { container, rerender } = render(<Page isListening={false} />);
    act(() => practice.open(sampleScore('Star')));
    expect(container.querySelector('.note-tile').textContent).toBe('C4');
    expect(screen.getByRole('status').textContent).toMatch(/microphone/);
    rerender(<Page />);
    expect(screen.getByRole('status').textContent).toBe('Play this');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('Note 2 of 42')).toBeTruthy();
    for (let i = 0; i < 41; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('0 of 42 were right the first time')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bar 3' }));
    expect(container.querySelector('.note-tile').textContent).toBe('F4');
  });

  test('sound reaches the score only while its page is shown', () => {
    const { unmount } = render(<Page />);
    act(() => practice.open(sampleScore('Star')));
    const sound = playNotes([{ at: 0, length: 0.5, midis: [60] }], 48000, 'piano');
    act(() => practice.push(sound, { sampleRate: 48000, run: {} }));
    expect(practice.follower.get().index).toBe(1);
    unmount();
    practice.push(sound, { sampleRate: 48000, run: {} });
    expect(practice.follower.get().index).toBe(1);
  });

  test('the sheet opens a file or the sample, and says when a file is no score', async () => {
    const onOpen = vi.fn();
    const { container } = render(<ScoreSheet onOpen={onOpen} onClose={vi.fn()} />);
    const input = container.querySelector('input[type=file]');
    expect(input.hasAttribute('accept')).toBe(false);
    fireEvent.change(input, { target: { files: [fileOf('no', 'a.pdf')] } });
    await waitFor(() => expect(screen.getByText(/Couldn’t read this file/)).toBeTruthy());
    fireEvent.change(input, { target: { files: [fileOf(wrap([note(pitch('C', 4))]), 'a.xml')] } });
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ title: 'Test piece' })));
    fireEvent.click(screen.getByRole('button', { name: /Twinkle/ }));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });
});

test('follows a bowed cello through a cheap phone, from its open C string across quick strings and through repeated notes', () => {
  const suite = [43, 50, 59, 57, 59, 50, 59, 50, 43, 50, 59, 57];
  for (const [notes, gap] of [[[36, 38, 40, 41, 43, 45], 0.5], [suite, 0.3], [[60, 60, 55, 55, 53, 53, 52, 52, 50, 50, 48], 0.25]]) {
    const sound = CHEAP_PHONE.apply(playNotes(notes.map((midi, i) => ({ at: 0.3 + i * gap, length: gap * 0.92, midis: [midi] })), 48000, 'cello'), 48000);
    const follower = createFollower(notes.map((midi) => ({ notes: [{ midi }] })));
    const frames = createPitchFrames(48000);
    for (let at = 0; at < sound.length; at += 2048) frames.push(sound.subarray(at, at + 2048)).forEach(follower.hear);
    expect(follower.get()).toMatchObject({ isDone: true, missed: [] });
  }
});
