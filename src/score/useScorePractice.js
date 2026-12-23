import { useCallback, useMemo, useRef, useState } from 'react';
import { createFollower } from './follower.js';
import { createPitchFrames } from './pitchFrames.js';
import { stepsOf } from './readScore.js';
import { guessSound, shiftSteps, SOUNDS_AS } from './soundsAs.js';

/** What of a score can be played: each part, and each hand of a part written on two staves. */
export function choicesOf(score) {
  return score.parts.flatMap((part, index) => {
    const hands = part.clefs.length === 2 ? [null, 0, 1].filter((staff) => stepsOf(part, staff).length) : [null];
    return hands.map((staff) => ({ id: `${index}:${staff ?? ''}`, part, index, staff, isHand: hands.length > 1 }));
  });
}

/**
 * The score open on the Play page, kept while other pages are looked at. push(chunk, { sampleRate, run }) checks the sound
 * against it; a new run is listening that started again.
 */
export function useScorePractice() {
  const [opened, setOpened] = useState(null); // { id, score }
  const [choiceId, setChoiceId] = useState(null);
  const [soundId, setSoundId] = useState(null); // how the instrument sounds, once chosen
  const choices = useMemo(() => (opened ? choicesOf(opened.score) : []), [opened]);
  const choice = choices.find(({ id }) => id === choiceId) ?? choices[0] ?? null;
  const isPrinted = Boolean(opened?.score.isPrinted);
  const sound = isPrinted && choice ? SOUNDS_AS.find(({ id }) => id === soundId) ?? guessSound(choice.part) : null;
  const shift = sound?.shift ?? 0;
  const steps = useMemo(() => (choice ? shiftSteps(stepsOf(choice.part, choice.staff), shift) : []), [choice, shift]);
  const follower = useMemo(() => (steps.length ? createFollower(steps) : null), [steps]);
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

  const open = useCallback((score) => { setChoiceId(null); setSoundId(null); setOpened((last) => ({ id: (last?.id ?? 0) + 1, score })); }, []);
  const close = useCallback(() => setOpened(null), []);
  return { score: opened?.score ?? null, id: opened?.id ?? 0, choices, choice, choose: setChoiceId, sound: sound?.id ?? null, chooseSound: setSoundId, steps, follower, attach, push, open, close };
}
