import { describe, expect, test } from 'vitest';
import { MUTED, chordPitchClasses, chordPlaces, chordShape, guitarShape, pianoKeys, placeNotes, soundingNotes } from '../src/learn/shapes.js';
import { INSTRUMENTS, STRINGED, playsLine } from '../src/learn/instruments.js';
import { fitSteps } from '../src/score/fitInstrument.js';
import { guessSound, shiftSteps } from '../src/score/soundsAs.js';
import { EN } from '../src/ui/i18n/en.js';

const ROOTS = Array.from({ length: 12 }, (_, i) => i);
const CHORDS = ROOTS.flatMap((root) => [
  { root, quality: 'major' }, { root, quality: 'minor' }, { root, quality: 'minor', kind: 'dim' },
]);
const name = ({ root, quality, kind }) => `${['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][root]}${kind ?? (quality === 'minor' ? 'm' : '')}`;

describe('guitarShape', () => {
  test.each(CHORDS.map((c) => [name(c), c]))('%s sounds exactly its three notes, root lowest', (_, chord) => {
    const { frets } = guitarShape(chord);
    const notes = soundingNotes(frets);
    expect(new Set(notes.map((n) => n % 12))).toEqual(new Set(chordPitchClasses(chord)));
    expect(Math.min(...notes) % 12).toBe(chord.root);
    expect(notes.length).toBeGreaterThanOrEqual(4);
  });

  test.each(CHORDS.map((c) => [name(c), c]))('%s fits in the 4-fret window the diagram shows', (_, chord) => {
    const { frets, baseFret, span } = guitarShape(chord);
    frets.filter((f) => f > 0).forEach((f) => {
      expect(f).toBeGreaterThanOrEqual(baseFret);
      expect(f).toBeLessThan(baseFret + span);
    });
  });

  test('uses the open shapes beginners know', () => {
    expect(guitarShape({ root: 0, quality: 'major' }).frets).toEqual([MUTED, 3, 2, 0, 1, 0]);
    expect(guitarShape({ root: 9, quality: 'minor' }).frets).toEqual([MUTED, 0, 2, 2, 1, 0]);
    expect(guitarShape({ root: 7, quality: 'major' }).barre).toBeNull();
  });

  test('F is the first-fret barre chord', () => {
    expect(guitarShape({ root: 5, quality: 'major' })).toEqual({
      frets: [1, 3, 3, 2, 1, 1], baseFret: 1, span: 4, barre: { fret: 1, from: 0, to: 5 },
    });
  });

  test('a high barre shape starts the diagram at its own fret', () => {
    const shape = guitarShape({ root: 11, quality: 'minor' }); // Bm: A-shape at fret 2 is lower than E-shape at 7
    expect(shape.frets).toEqual([MUTED, 2, 4, 4, 3, 2]);
    expect(shape.baseFret).toBe(1);
    expect(guitarShape({ root: 1, quality: 'minor' }).frets).toEqual([MUTED, 4, 6, 6, 5, 4]); // C#m
    expect(guitarShape({ root: 1, quality: 'minor' }).baseFret).toBe(4);
  });

  test('no chord, no shape', () => {
    expect(guitarShape(null)).toBeNull();
  });
});

describe('pianoKeys', () => {
  test('root position from middle C upward', () => {
    expect(pianoKeys({ root: 0, quality: 'major' })).toEqual([60, 64, 67]);
    expect(pianoKeys({ root: 9, quality: 'minor' })).toEqual([69, 72, 76]);
    expect(pianoKeys({ root: 11, quality: 'minor', kind: 'dim' })).toEqual([71, 74, 77]);
    expect(pianoKeys(null)).toEqual([]);
  });
});

describe('other instruments', () => {
  const chords = Array.from({ length: 12 }, (_, root) => [{ root, quality: 'major' }, { root, quality: 'minor' }, { root, quality: 'minor', kind: 'dim' }]).flat();
  const places = (midis, id) => placeNotes(midis, id)?.map(({ string, fret }) => [string, fret]) ?? null;
  const step = (...midis) => ({ beat: 0, measure: 0, notes: midis.map((midi) => ({ midi, diatonic: 0 })) });
  const midisOf = ({ steps }) => steps.map(({ notes }) => notes.map(({ midi }) => midi));

  test('each has its letters for its strings, as they are tuned', () => {
    for (const { tuning, names } of Object.values(STRINGED)) if (names) expect([...names].map((name) => ({ C: 0, D: 2, E: 4, G: 7, A: 9 })[name])).toEqual(tuning.map((midi) => midi % 12));
  });

  test('a ukulele holds every chord with all of its notes and no other', () => {
    for (const chord of chords) {
      const { frets } = chordShape(chord, 'ukulele');
      expect([...new Set(soundingNotes(frets, 'ukulele').map((midi) => midi % 12))].sort()).toEqual(chordPitchClasses(chord).sort());
      expect(Math.max(...frets)).toBeLessThanOrEqual(7);
    }
    expect(chordShape({ root: 0, quality: 'major' }, 'ukulele').frets).toEqual([0, 0, 0, 3]);
  });

  test('notes lie in first position where they can, and two under a bow lie side by side', () => {
    expect(places([50], 'cello')).toEqual([[2, 0]]);
    expect(places([55], 'cello')).toEqual([[2, 5]]);
    expect(places([31], 'bass')).toEqual([[0, 3]]);
    expect(places([83], 'violin')).toEqual([[3, 7]]);
    expect(places([36, 43], 'cello')).toEqual([[0, 0], [1, 0]]);
    const [a, b] = places([36, 57], 'cello'); // not the open outer strings
    expect(Math.abs(a[0] - b[0])).toBe(1);
    expect(places([54], 'violin')).toBeNull();
  });

  test('where one note follows another, a chord is shown as its root and the rest of its notes', () => {
    for (const id of INSTRUMENTS.filter(playsLine)) for (const chord of chords) {
      const found = chordPlaces(chord, id);
      expect(found.map(({ midi }) => midi % 12)).toEqual(chordPitchClasses(chord));
      expect(found[0].midi - Math.min(...STRINGED[id].tuning)).toBeLessThan(12);
    }
  });

  test('music for something else becomes one tune in reach; its own stays as written', () => {
    const tune = [step(60), step(64, 67, 72), step(69)];
    expect(midisOf(fitSteps(tune, { instrument: 'cello' }))).toEqual([[48], [60], [57]]);
    expect(fitSteps(tune, { instrument: 'violin' }).by).toBe(0);
    expect(fitSteps(tune, { instrument: 'cello', name: 'Violoncello' })).toEqual({ steps: tune, by: 0 });
    expect(fitSteps(tune, { instrument: 'guitar' }).steps).toBe(tune);
    expect(fitSteps(tune, { instrument: 'cello', isSettled: true }).by).toBe(0);
    const [low] = fitSteps([step(28)], { instrument: 'violin' }).steps;
    expect(low.notes[0].midi % 12).toBe(28 % 12);
    expect(places([low.notes[0].midi], 'violin')).not.toBeNull();
  });

  test('a bass page that names nobody sounds an octave lower, so its low E is the open string', () => {
    const page = { name: null, clefs: [{ sign: 'F', base: 18 }], steps: [40, 43, 50].map((midi) => step(midi)).map((s) => ({ ...s, notes: s.notes.map((note) => ({ ...note, midi: note.midi, diatonic: { 40: 16, 43: 18, 50: 22 }[note.midi], alter: 0 })) })) };
    for (const instrument of ['bass', 'doubleBass']) for (const name of [null, 'Bass', 'Bass 1']) {
      const { shift } = guessSound({ ...page, name }, { instrument });
      const { steps } = fitSteps(shiftSteps(page.steps, shift), { instrument, name });
      expect(places([steps[0].notes[0].midi], instrument)).toEqual([[0, 0]]);
    }
    expect(guessSound({ ...page, name: 'Bassoon' }, { instrument: 'bass' }).id).toBe('written');
    expect(guessSound(page, { instrument: 'cello' }).id).toBe('written');
  });

  test('a page that names nobody keeps two strings under a bow when it is in the clef of the instrument', () => {
    const own = [step(36, 43), step(50), step(50, 57)];
    const [bass, treble] = [[{ sign: 'F', base: 18 }], [{ sign: 'G', base: 30 }]];
    expect(fitSteps(own, { instrument: 'cello', clefs: bass })).toEqual({ steps: own, by: 0 });
    expect(midisOf(fitSteps(own, { instrument: 'cello', clefs: treble }))).toEqual([[43], [50], [57]]);
    expect(midisOf(fitSteps(own, { instrument: 'cello', name: 'Piano', clefs: bass }))).toEqual([[43], [50], [57]]);
    expect(midisOf(fitSteps([step(36, 37)], { instrument: 'cello', clefs: bass }))).toEqual([[37]]); // both only on the lowest string
  });

  test('of a song without a sheet, they play the root of each chord', () => {
    expect(midisOf(fitSteps([step(52, 55, 59), step(48, 52, 55)], { instrument: 'bass', isSong: true }))).toEqual([[28], [36]]);
    expect(midisOf(fitSteps([step(48, 52, 55)], { instrument: 'ukulele', isSong: true }))).toEqual([[48, 52, 55]]);
  });

  test('every instrument has a name', () => { for (const id of INSTRUMENTS) expect(EN[`learn.instrument.${id}`]).toBeTruthy(); });
});
