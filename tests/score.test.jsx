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
import { createPlayThrough, scoreOf } from '../src/score/playThrough.js';
import { readScore, stepsOf } from '../src/score/readScore.js';
import { sampleScore } from '../src/score/sampleScore.js';
import { shortName } from '../src/harmony/theory.js';
import { barChords } from '../src/score/barChords.js';
import { namesOver, readChordName } from '../src/score/chordNames.js';
import { guitarShape, placeNotes, soundingNotes } from '../src/learn/shapes.js';
import { strumGuitar } from '../src/sound/eval/pluckedStrings.js';
import { withCapo, writtenPitch } from '../src/score/capoSheet.js';
import { guessSound } from '../src/score/soundsAs.js';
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

const SLOW = 20000; // the phone's sound takes a while to work out beside the other tests

describe('strumming the chord that is drawn', () => {
  const shapeOf = (root, quality = 'major') => soundingNotes(guitarShape({ root, quality }).frets);
  const [C, F, G, Am] = [shapeOf(0), shapeOf(5), shapeOf(7), shapeOf(9, 'minor')];
  const steps = [[60, C], [67, C], [69, F], [65, F]].map(([midi, chord]) => ({ notes: [{ midi }], chord: [...new Set(chord.map((note) => note % 12))] }));
  const strum = (shapes, isPhone) => {
    const sound = strumGuitar(shapes.map((midis, i) => ({ at: 0.4 + i * 0.8, midis, isUp: i % 2 === 1, scrape: true })), 48000);
    return createPitchFrames(48000).push(isPhone ? CHEAP_PHONE.apply(sound, 48000) : sound);
  };
  const after = (shapes, isPhone) => { const follower = createFollower(steps); strum(shapes, isPhone).forEach(follower.hear); return follower.get(); };

  test.each([['clean', false], ['a cheap phone', true]])('moves one note on for every strum, however long it rings: %s', (_, isPhone) => {
    expect(after([C], isPhone)).toMatchObject({ index: 1, wrong: null, heardChord: null, missed: [] });
    expect(after([C, C, F], isPhone)).toMatchObject({ index: 3, missed: [] });
    expect(after([C, C, F, F], isPhone)).toMatchObject({ isDone: true, missed: [] });
  }, SLOW);

  test.each([['clean', false], ['a cheap phone', true]])('another chord is named and waited for: %s', (_, isPhone) => {
    expect(after([G], isPhone)).toMatchObject({ index: 0, heardChord: { root: 7, quality: 'major' }, wrong: null, missed: [0] });
    expect(after([Am, G], isPhone)).toMatchObject({ index: 0, heardChord: { root: 7, quality: 'major' } });
    expect(after([G, C], isPhone)).toMatchObject({ index: 1, heardChord: null, missed: [0] });
  }, SLOW);

  test('one string still counts as one note', () => {
    expect(after([[60]])).toMatchObject({ index: 1, missed: [] });
    expect(after([[62]])).toMatchObject({ index: 0, wrong: 62, heardChord: null });
  }, SLOW);

  test.each([['clean', false], ['a cheap phone', true]])('played through, only the wrong chord is marked: %s', (_, isPhone) => {
    const markOf = (shapes) => { const run = createPlayThrough(steps); strum(shapes, isPhone).forEach(run.hear); run.finish(); return run.get().missed; };
    expect(markOf([C, C, F, F])).toEqual([]);
    expect(markOf([C, G, F, F])).toEqual([1]);
    expect(markOf([C, C, F])).toEqual([3]);
  }, SLOW);
});

test('notes are placed in the chord that is drawn, near it, or low on the neck', () => {
  const at = (midis, chord) => placeNotes(midis, guitarShape(chord))?.map(({ string, fret }) => [6 - string, fret]) ?? null;
  const C = { root: 0, quality: 'major' };
  expect(at([60], C)).toEqual([[2, 1]]);
  expect(at([64], C)).toEqual([[1, 0]]);
  expect(at([48, 52], C)).toEqual([[5, 3], [4, 2]]);
  expect(at([67], C)).toEqual([[1, 3]]);
  expect(at([72], C)).toEqual([[1, 8]]);
  expect(at([60], { root: 8, quality: 'major' })).toEqual([[3, 5]]); // A♭ is held at the fourth fret
  expect(at([48, 52, 55, 60, 64])).toEqual([[5, 3], [4, 2], [3, 0], [2, 1], [1, 0]]);
  expect(at([36], C)).toBeNull();
});

test('chords follow the notes where a piece in minor turns to major', () => {
  const bar = (midis, measure) => midis.map((midi, i) => ({ beat: measure * 3 + i, measure, notes: [{ midi, beats: 1 }] }));
  const minor = Array.from({ length: 10 }, (_, i) => (i % 4 === 2 ? [57, 60, 64] : [52, 55, 59]));
  const major = Array.from({ length: 10 }, (_, i) => (i % 4 === 2 ? [57, 61, 64] : [52, 56, 59]));
  const all = [...minor, ...major];
  const { chords } = barChords(all.flatMap(bar), all.map((_, i) => ({ beat: i * 3 })));
  const at = (index) => chords.findLast(({ beat }) => beat <= index * 3).chord;
  expect([at(0), at(2), at(12), at(19)]).toEqual([{ root: 4, quality: 'minor' }, { root: 9, quality: 'minor' }, { root: 9, quality: 'major' }, { root: 4, quality: 'major' }]);
});

test('a page that names no instrument is a guitar\'s when its notes go as low as one', () => {
  const part = (midi, name = null) => ({ name, clefs: [{ sign: 'G', base: 30 }], steps: [{ notes: [{ midi: 72 }] }, { notes: [{ midi }] }] });
  expect([part(52), part(50), part(60), part(45), part(52, 'Oboe')].map((item) => guessSound(item).id)).toEqual(['octave', 'octave', 'written', 'written', 'written']);
});

test('chord names on a page are read, and other words are not', () => {
  expect(['C', 'F#m7', 'B♭maj7', 'G/B', 'Bdim', 'Asus4', 'Dm7b5'].map(readChordName)).toEqual([
    { root: 0, quality: 'major' }, { root: 6, quality: 'minor' }, { root: 10, quality: 'major' }, { root: 7, quality: 'major' },
    { root: 11, quality: 'minor', kind: 'dim' }, { root: 9, quality: 'major' }, { root: 2, quality: 'minor', kind: 'dim' }]);
  expect(['Allegro', 'Guitar', 'D.C.', 'Fine', '12', 'mf'].map(readChordName)).toEqual([null, null, null, null, null, null]);
  const staff = { space: 10, top: 100, left: 0, right: 500 };
  const texts = [{ x: 50, y: 60, right: 60, size: 14, text: 'F' }, { x: 60, y: 58, right: 68, size: 14, text: '♯m7' }, { x: 200, y: 60, right: 212, size: 14, text: 'C' }, { x: 300, y: 60, right: 380, size: 14, text: 'Fine' }, { x: 90, y: 300, right: 99, size: 14, text: 'G' }];
  expect(namesOver({ texts }, staff)).toEqual([{ x: 50, chord: { root: 6, quality: 'minor' } }, { x: 200, chord: { root: 0, quality: 'major' } }]);
});

test('MusicXML keeps the chord names of its page', async () => {
  const name = (step, kind) => `<harmony><root><root-step>${step}</root-step></root><kind>${kind}</kind></harmony>`;
  const { parts: [part] } = await readScore([fileOf(wrap([name('G', 'dominant') + note(pitch('B', 4), 4) + name('A', 'minor-seventh') + note(pitch('C', 5), 4)]), 'x.musicxml')]);
  expect(part.chords).toEqual([{ beat: 0, chord: { root: 7, quality: 'major' } }, { beat: 2, chord: { root: 9, quality: 'minor' } }]);
});

describe('playing a whole piece to be marked', () => {
  const RATE = 48000;
  const TUNE = [60, 60, 67, 67, 69, 69, 67, 65, 65, 64, 64, 62, 62, 60];
  const stepsFor = (midis) => midis.map((midi) => ({ notes: [{ midi }] }));
  /** played: a note, or null for one left out. gaps: seconds from one note to the next. */
  const perform = (played, { isPhone = false, timbre = 'piano', gap = () => 0.45, tail = 3 } = {}) => {
    let at = 0.3;
    const notes = played.flatMap((midi, i) => { const from = at; at += midi === null ? 0 : gap(i); return midi === null ? [] : [{ at: from, length: gap(i) * 0.9, midis: [midi] }]; });
    const clean = playNotes(notes, RATE, timbre);
    const padded = new Float32Array(clean.length + RATE * tail);
    padded.set(clean);
    return isPhone ? CHEAP_PHONE.apply(padded, RATE) : padded;
  };
  const listen = (run, sound) => {
    const frames = createPitchFrames(RATE);
    for (let at = 0; at < sound.length; at += 2048) frames.push(sound.subarray(at, at + 2048)).forEach(run.hear);
  };
  const markOf = (played, options) => { const run = createPlayThrough(stepsFor(TUNE)); listen(run, perform(played, options)); return run.get(); };

  test.each([
    ['piano', {}], ['a cello through a cheap phone', { isPhone: true, timbre: 'cello' }], ['slowing down, through a cheap phone', { isPhone: true, gap: (i) => 0.35 + 0.03 * i }],
  ])('a performance without a mistake ends by itself with nearly everything right: %s', (_, options) => {
    const view = markOf(TUNE, options);
    expect(view.isDone).toBe(true);
    expect(view.missed.length).toBeLessThanOrEqual(1);
  }, SLOW);

  test('goes on past a wrong note and a note left out, and marks just those', () => {
    const scale = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76];
    const run = createPlayThrough(stepsFor(scale));
    listen(run, perform(scale.with(3, 66).with(6, null)));
    expect(run.get()).toMatchObject({ isDone: true, index: 9 });
    expect(run.get().missed).toEqual(expect.arrayContaining([3, 6]));
    expect(run.get().missed.length).toBeLessThanOrEqual(3); // a note beside a mistake may be marked with it
  });

  test('a long pause does not lose the place, though a phone turns the room up in it', () => {
    const view = markOf(TUNE, { isPhone: true, gap: (i) => (i === 6 ? 5 : 0.45) });
    expect(view.isDone).toBe(true);
    expect(view.missed.length).toBeLessThanOrEqual(1);
  });

  test('stopping early counts the rest as missed; silence alone starts nothing; again starts clean', () => {
    const run = createPlayThrough(stepsFor(TUNE));
    run.hear({ time: 0.1, peaks: [], attackAt: -Infinity });
    expect(run.get().isStarted).toBe(false);
    listen(run, perform(TUNE.slice(0, 4), { tail: 0 }));
    run.finish();
    expect(run.get()).toMatchObject({ isDone: true, index: 3 });
    expect(run.get().missed).toEqual(expect.arrayContaining([4, 5, 6, 7, 8, 9, 10, 11, 12, 13]));
    run.restart();
    expect(run.get()).toMatchObject({ isDone: false, isStarted: false, index: 0, missed: [] });
  });

  test('a pause of the microphone keeps the place', () => {
    const run = createPlayThrough(stepsFor(TUNE));
    listen(run, perform(TUNE.slice(0, 7), { tail: 0 }));
    run.resume();
    listen(run, perform(TUNE.slice(7)));
    expect(run.get().isDone).toBe(true);
    expect(run.get().missed.length).toBeLessThanOrEqual(1);
  });

  test('100 is only for no mistake at all', () => {
    expect([scoreOf(300, 0), scoreOf(300, 1), scoreOf(4, 1), scoreOf(4, 4)]).toEqual([100, 99, 75, 0]);
  });
});

describe('a capo', () => {
  const [part] = sampleScore('x').parts;
  const namesOf = (steps) => steps.map(({ notes }) => notes.map(({ letter, alter, diatonic }) => letter + ({ '-1': '♭', 1: '♯' }[alter] ?? '') + Math.floor(diatonic / 7)).join('+'));

  test('writes the notes as they are pressed, and they sound as before', () => {
    const steps = withCapo(part.steps, 2, part);
    expect(namesOf(steps).slice(0, 7)).toEqual(['B♭3', 'B♭3', 'F4', 'F4', 'G4', 'G4', 'F4']);
    expect(midisOf(steps)).toEqual(midisOf(part.steps));
    expect(steps[0].notes[0].shown).toBe(58);
    expect(withCapo(part.steps, 0, part)).toBe(part.steps);
  });

  test.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])('every written note is the sounding one less the capo, at fret %i, without double signs', (capo) => {
    withCapo(part.steps, capo, part).forEach(({ notes }) => notes.forEach((note) => {
      expect((note.midi - capo - writtenPitch(note)) % 12).toBe(0);
      expect(Math.abs(note.alter)).toBeLessThanOrEqual(1);
    }));
  });

  test('a note below the open strings goes up an octave', () => {
    const low = { midi: 40, diatonic: 16, letter: 'E', alter: 0, staff: 0, beats: 1 };
    const [step] = withCapo([{ beat: 0, measure: 0, notes: [low] }], 2, { clefs: [{ sign: 'G', base: 23 }] });
    expect(step.notes[0]).toMatchObject({ midi: 52, letter: 'D' });
    expect(writtenPitch(step.notes[0])).toBe(50);
  });
});

test('works out the chords of a tune, two in a bar where it changes', () => {
  const [part] = sampleScore('x').parts;
  const { key, chords } = barChords(part.steps, part.measures);
  expect(key).toMatchObject({ tonic: 0, mode: 'major' });
  expect(chords.slice(0, 7).map(({ beat, chord }) => [beat, shortName(chord)])).toEqual([[0, 'C'], [4, 'F'], [6, 'C'], [8, 'F'], [10, 'C'], [12, 'G'], [14, 'C']]);
  expect(barChords([], [{ beat: 0 }])).toMatchObject({ chords: [] });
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
    expect(container.querySelector('.score-status').textContent).toMatch(/microphone/);
    rerender(<Page />);
    expect(container.querySelector('.score-status').textContent).toBe('Play this');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('Note 2 of 42')).toBeTruthy();
    for (let i = 0; i < 41; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('0 of 42 were right the first time')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bar 3' }));
    expect(container.querySelector('.note-tile').textContent).toBe('F4');
  });

  test('plays through to a mark out of 100, and a bar opens in practice', () => {
    const { container } = render(<Page />);
    act(() => practice.open(sampleScore('Star')));
    fireEvent.click(screen.getByRole('radio', { name: 'Play through' }));
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Finish and score' }).disabled).toBe(true);
    const sound = playNotes([60, 60, 67, 67].map((midi, i) => ({ at: 0.3 + i * 0.45, length: 0.4, midis: [midi] })), 48000, 'piano');
    act(() => practice.push(sound, { sampleRate: 48000, run: {} }));
    expect(container.querySelector('.score-status').textContent).toBe('Listening');
    fireEvent.click(screen.getByRole('button', { name: 'Finish and score' }));
    expect(screen.getByRole('heading', { name: '9 out of 100' })).toBeTruthy();
    expect(screen.getByText(/stopped at bar 1/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bar 3' }));
    expect(screen.getByRole('radio', { name: 'Practise' }).getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('.note-tile').textContent).toBe('F4');
  });

  test('a capo redraws the notes, their place and the chord names, keeps the place and the sound, and starts at none for the next score', () => {
    const { container } = render(<Page />);
    act(() => practice.open(sampleScore('Star')));
    for (let i = 0; i < 2; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    const shown = () => [container.querySelector('.note-tile').textContent, [...container.querySelectorAll('.note-place span')].map((span) => span.textContent).join(' ')];
    expect(shown()).toEqual(['G4', 'String 1 Fret 3']);
    expect([...container.querySelectorAll('.staff-chord')].slice(0, 3).map((name) => name.textContent)).toEqual(['C', 'F', 'C']);
    fireEvent.click(screen.getByRole('button', { name: 'Capo one fret up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Capo one fret up' }));
    expect(screen.getByText('Capo 2')).toBeTruthy();
    expect(shown()).toEqual(['F4', 'String 1 Fret 1']);
    expect([...container.querySelectorAll('.staff-chord')].slice(0, 2).map((name) => name.textContent)).toEqual(['B♭', 'E♭']);
    expect(practice.follower.get().index).toBe(2);
    act(() => practice.push(playNotes([{ at: 0, length: 0.5, midis: [67] }], 48000, 'guitar'), { sampleRate: 48000, run: {} }));
    expect(practice.follower.get().index).toBe(3);
    act(() => practice.open(sampleScore('Star')));
    expect(practice.capo).toBe(0);
    expect(practice.follower.get().index).toBe(0);
  });

  test('the tile says where a guitar has its note, beside the chord of the bar', () => {
    const { container } = render(<Page />);
    const words = () => [...container.querySelectorAll('.note-place span')].map((span) => span.textContent).join(' ');
    act(() => practice.open(sampleScore('Star')));
    expect(words()).toBe('String 2 Fret 1'); // C4
    act(() => practice.follower.jump(9));
    expect([container.querySelector('.note-tile').textContent, words()]).toEqual(['E4', 'String 1 Open']);
    expect([...container.querySelectorAll('.note-mark')].map((mark) => mark.textContent)).toEqual(['E']);
    fireEvent.click(screen.getByRole('radio', { name: 'Piano' }));
    expect([...container.querySelectorAll('.note-mark')].map((mark) => mark.textContent)).toEqual(['E']);
    expect(container.querySelector('.score-chord-name').textContent).toBe('C');
    expect(words()).toBe('');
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
