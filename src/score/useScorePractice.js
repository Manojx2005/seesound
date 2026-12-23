import { useCallback, useMemo, useRef, useState } from 'react';
import { transposeChord, transposeKey } from '../learn/capo.js';
import { chordPitchClasses } from '../learn/shapes.js';
import { barChords } from './barChords.js';
import { areChords } from './chordNames.js';
import { withCapo, writtenPitch } from './capoSheet.js';
import { createFollower } from './follower.js';
import { createPlayThrough } from './playThrough.js';
import { createPitchFrames } from './pitchFrames.js';
import { stepsOf } from './readScore.js';
import { canHaveCapo, guessSound, shiftSteps, SOUNDS_AS } from './soundsAs.js';

const BEAT_SLACK = 0.01;
const NO_CAPO = Object.freeze({ frets: 0, at: 0 });

/** What of a score can be played: each part, and each hand of a part written on two staves. */
export function choicesOf(score) {
  return score.parts.flatMap((part, index) => {
    const hands = part.clefs.length === 2 ? [null, 0, 1].filter((staff) => stepsOf(part, staff).length) : [null];
    return hands.map((staff) => ({ id: `${index}:${staff ?? ''}`, part, index, staff, isHand: hands.length > 1 }));
  });
}

/** The chords of a part as its page is written, whatever the instrument sounds like: those it names, or a guess. */
function chordsOf({ steps, measures, chords }) {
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
  const [soundId, setSoundId] = useState(null); // how the instrument sounds, once chosen
  const [capo, setCapoAt] = useState(NO_CAPO); // at: the step the player was at when it was changed
  const [isThrough, setThrough] = useState(false); // played to the end without waiting, then marked
  const choices = useMemo(() => (opened ? choicesOf(opened.score) : []), [opened]);
  const choice = choices.find(({ id }) => id === choiceId) ?? choices[0] ?? null;
  const isPrinted = Boolean(opened?.score.isPrinted);
  const sound = isPrinted && choice ? SOUNDS_AS.find(({ id }) => id === soundId) ?? guessSound(choice.part) : null;
  const shift = sound?.shift ?? 0;
  const hasCapo = Boolean(choice) && canHaveCapo(choice.part, sound?.id ?? null);
  const frets = hasCapo ? capo.frets : 0;
  const part = choice?.part ?? null;
  const written = useMemo(() => (part ? chordsOf(part) : null), [part]);
  const steps = useMemo(() => (choice ? withCapo(withChords(shiftSteps(stepsOf(choice.part, choice.staff), shift), written.chords), frets, choice.part) : []), [choice, written, shift, frets]);
  const followers = useMemo(() => (steps.length ? followersFor(steps, capo.at) : null), [steps, capo.at]);
  const follower = followers && (isThrough ? followers.through : followers.waiting);
  const musicalKey = useMemo(() => transposeKey(written?.key ?? null, frets), [written, frets]);
  const chords = useMemo(() => (written?.chords ?? []).map(({ beat, chord }) => ({ beat, chord: transposeChord(chord, frets) })), [written, frets]);
  const live = useRef({ follower: null, run: null, frames: null });

  const push = useCallback((chunk, { sampleRate, run }) => {
    const state = live.current;
    if (!state.follower) { state.run = null; return; }
    if (run !== state.run) {
      state.run = run;
      state.frames = createPitchFrames(sampleRate);
      state.follower.resume();
    }
    for (const frame of state.frames.push(chunk)) state.follower.hear(frame);
  }, []);
  const attach = useCallback((next) => { live.current = { follower: next, run: null, frames: null }; }, []);

  const setCapo = (next) => setCapoAt({ frets: next, at: follower.get().isDone ? 0 : follower.get().index });
  const choose = (id) => { setCapoAt((last) => ({ ...last, at: 0 })); setChoiceId(id); };
  const chooseSound = (id) => { setCapoAt((last) => ({ ...last, at: 0 })); setSoundId(id); };
  const chooseThrough = (next) => { if (next) followers.through.restart(); setThrough(next); };
  /** From a mark to working on it: the waiting practice, at that step. */
  const practiseFrom = (index) => { followers.waiting.jump(index); setThrough(false); };

  const open = useCallback((score) => { setChoiceId(null); setSoundId(null); setCapoAt(NO_CAPO); setThrough(false); setOpened((last) => ({ id: (last?.id ?? 0) + 1, score })); }, []);
  const close = useCallback(() => setOpened(null), []);
  return {
    score: opened?.score ?? null, id: opened?.id ?? 0, choices, choice, choose, sound: sound?.id ?? null, chooseSound,
    hasCapo, capo: frets, setCapo, chords, areNamed: Boolean(written?.isNamed), musicalKey, isThrough, chooseThrough, practiseFrom, steps, follower, attach, push, open, close,
  };
}
