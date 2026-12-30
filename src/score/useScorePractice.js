import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { transposeChord, transposeKey } from '../learn/capo.js';
import { readInstrument, useInstrument } from '../learn/ChordDiagram.jsx';
import { playsLine } from '../learn/instruments.js';
import { chordPitchClasses } from '../learn/shapes.js';
import { barChords } from './barChords.js';
import { areChords } from './chordNames.js';
import { withCapo, writtenPitch } from './capoSheet.js';
import { fitSteps } from './fitInstrument.js';
import { createFollower } from './follower.js';
import { onePlayerPart } from './onePlayer.js';
import { createPlayThrough } from './playThrough.js';
import { listeningParts } from '../harmony/listening.js';
import { stepsOf } from './readScore.js';
import { canHaveCapo, guessSound, shiftSteps, SOUNDS_AS } from './soundsAs.js';

const BEAT_SLACK = 0.01;
const NO_CHORDS = Object.freeze([]);
const NO_CAPO = Object.freeze({ frets: 0, at: 0 });

const ONE = 'one'; // the choice of the tune and everybody's chords
const mod12 = (n) => ((n % 12) + 12) % 12;

/** What of a score can be played: of a score for several, all of it as one player can; each part; and each hand of a part written on two staves. */
export function choicesOf(score) {
  const one = onePlayerPart(score);
  const parts = score.parts.flatMap((part, index) => {
    const hands = part.clefs.length === 2 ? [null, 0, 1].filter((staff) => stepsOf(part, staff).length) : [null];
    return hands.map((staff) => ({ id: `${index}:${staff ?? ''}`, part, index, staff, isHand: hands.length > 1 }));
  });
  return one ? [{ id: ONE, part: one, index: -1, staff: null, isHand: false }, ...parts] : parts;
}

/**
 * The chords of a part as its page is written, whatever the instrument sounds like: those it names, or a guess. band: the
 * one-player part of a score for several, whose chords come from everybody; one voice alone says little. shift: how the part sounds.
 */
function chordsOf(part, band, shift) {
  const { steps, measures, chords } = part;
  if (part.key !== undefined) return part; // worked out already
  if (band && !areChords(chords)) {
    const [note] = steps[0].notes;
    const by = mod12(note.midi + shift - writtenPitch(note));
    return { key: transposeKey(band.key, by), chords: band.chords.map(({ beat, chord }) => ({ beat, chord: transposeChord(chord, by) })), isNamed: band.isNamed };
  }
  const guess = barChords(steps.map((step) => ({ ...step, notes: step.notes.map((note) => ({ ...note, midi: writtenPitch(note) })) })), measures);
  return areChords(chords) ? { key: guess.key, chords: chords.toSorted((a, b) => a.beat - b.beat), isNamed: true } : { ...guess, isNamed: false };
}

/** The chord at a beat. */
export const chordAt = (chords, beat) => chords.findLast((item) => item.beat <= beat + BEAT_SLACK)?.chord ?? null;

/** Every step with the pitch classes of its chord as they sound: strumming the chord that is drawn counts too. */
function withChords(steps, chords) {
  return steps.map((step) => {
    const chord = chordAt(chords, step.beat);
    if (!chord) return step;
    const shift = step.notes[0].midi - writtenPitch(step.notes[0]);
    return { ...step, chord: chordPitchClasses(chord).map((pc) => (((pc + shift) % 12) + 12) % 12) };
  });
}

/** Followers for the same music written anew go on from the step that was reached. */
function followersFor(steps, at) {
  const waiting = createFollower(steps);
  if (at > 0 && at < steps.length) waiting.jump(at);
  return { waiting, through: createPlayThrough(steps) };
}

/**
 * The score open on the Play page, kept while other pages are looked at. push(chunk, { sampleRate, run }) checks the sound
 * against it; a new run is listening that started again.
 */
export function useScorePractice() {
  const [opened, setOpened] = useState(null); // { id, score }
  const [choiceId, setChoiceId] = useState(null);
  const [isAsking, setAsking] = useState(false); // what the player plays, when a score for several is opened
  const [soundId, setSoundId] = useState(null); // how the instrument sounds, once chosen
  const [capo, setCapoAt] = useState(NO_CAPO); // at: the step the player was at when it was changed
  const [isThrough, setThrough] = useState(false); // played to the end without waiting, then marked
  const [isLooping, setLooping] = useState(false); // one bar over and over
  const choices = useMemo(() => (opened ? choicesOf(opened.score) : []), [opened]);
  const choice = choices.find(({ id }) => id === choiceId) ?? choices[0] ?? null;
  const [instrument, setInstrument] = useInstrument();
  const guess = useMemo(() => (choice ? guessSound(choice.part, { instrument, isPrinted: Boolean(opened.score.isPrinted) }) : null), [choice, instrument, opened]);
  const sound = guess && (SOUNDS_AS.find(({ id }) => id === soundId) ?? guess); // null: the file says how it sounds
  const shift = sound?.shift ?? 0;
  const hasCapo = Boolean(choice) && instrument === 'guitar' && canHaveCapo(choice.part, sound?.id ?? null);
  const frets = hasCapo ? capo.frets : 0;
  const part = choice?.part ?? null;
  const band = choices[0]?.id === ONE ? choices[0].part : null;
  const written = useMemo(() => (part ? chordsOf(part, band, shift) : null), [part, band, shift]);
  const isSettled = soundId !== null;
  const fitted = useMemo(() => (choice ? fitSteps(shiftSteps(stepsOf(choice.part, choice.staff), shift), { instrument, name: choice.part.name, clefs: choice.part.clefs, isSong: Boolean(opened.score.isSong), isSettled }) : null), [choice, shift, instrument, isSettled, opened]);
  const isLine = playsLine(instrument); // no chord is strummed on it
  const steps = useMemo(() => (choice ? withCapo(isLine ? fitted.steps : withChords(fitted.steps, written.chords), frets, choice.part) : []), [choice, fitted, isLine, written, frets]);
  const followers = useMemo(() => (steps.length ? followersFor(steps, capo.at) : null), [steps, capo.at]);
  const follower = followers && (isThrough ? followers.through : followers.waiting);
  useEffect(() => { followers?.waiting.loop(isLooping); }, [followers, isLooping]);
  const musicalKey = useMemo(() => transposeKey(written?.key ?? null, frets), [written, frets]);
  const chords = useMemo(() => (written?.chords ?? []).map(({ beat, chord }) => ({ beat, chord: transposeChord(chord, frets) })), [written, frets]);
  const live = useRef({ follower: null, run: null, frames: null });
  const isPiano = instrument === 'piano' && Boolean(opened?.score.isSong); // with a sheet, a piano's notes are followed themselves
  const isSingleLine = useMemo(() => isLine && steps.every(({ notes }) => notes.length === 1), [isLine, steps]);
  const player = isPiano ? 'isPiano' : instrument === 'ukulele' ? 'isUkulele' : isSingleLine ? 'isLine' : null; // what to listen for

  const push = useCallback((chunk, { sampleRate, run }) => {
    const state = live.current;
    if (!state.follower) { state.run = null; return; }
    if (run !== state.run || player !== state.player) {
      state.run = run;
      state.player = player;
      state.frames = listeningParts().createPitchFrames(sampleRate, player ? { [player]: true } : {});
      state.follower.resume();
    }
    for (const frame of state.frames.push(chunk)) state.follower.hear(frame);
  }, [player]);
  const attach = useCallback((next) => { live.current = { follower: next, run: null, frames: null }; }, []);

  const place = () => (!follower || follower.get().isDone ? 0 : follower.get().index);
  const setCapo = (next) => setCapoAt({ frets: next, at: place() });
  const choose = (id) => { setCapoAt((last) => ({ ...last, at: 0 })); setChoiceId(id); setAsking(false); };
  const chooseSound = (id) => { const at = place(); setCapoAt((last) => ({ ...last, at })); setSoundId(id); };
  const chooseInstrument = (id) => { const at = place(); setCapoAt((last) => ({ ...last, at })); setInstrument(id); };
  const chooseThrough = (next) => { if (next) followers.through.restart(); setThrough(next); };
  /** From a mark to working on it: the waiting practice, at that step. */
  const practiseFrom = (index) => { followers.waiting.jump(index); setThrough(false); };

  const open = useCallback((score) => { setChoiceId(null); setAsking(score.parts.length > 1); setSoundId(null); setCapoAt(NO_CAPO); setThrough(false); setLooping(false); setInstrument(readInstrument()); setOpened((last) => ({ id: (last?.id ?? 0) + 1, score })); }, [setInstrument]);
  const close = useCallback(() => setOpened(null), []);
  return {
    score: opened?.score ?? null, id: opened?.id ?? 0, choices, choice, choose, isAsking: isAsking && Boolean(band), stopAsking: () => setAsking(false), sound: sound?.id ?? null, shift: shift + (fitted?.by ?? 0), isMoved: Boolean(fitted?.by), chooseSound, instrument, chooseInstrument,
    hasCapo, capo: frets, setCapo, chords, writtenChords: written?.chords ?? NO_CHORDS, areNamed: Boolean(written?.isNamed), musicalKey, isThrough, chooseThrough, isLooping, setLooping, practiseFrom, steps, follower, attach, push, open, close,
  };
}
