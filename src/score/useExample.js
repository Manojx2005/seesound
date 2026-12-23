import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundFor } from '../learn/instruments.js';
import { chordShape, pianoKeys, soundingNotes } from '../learn/shapes.js';
import { createExample, eventsOf, isOwn, lineOf, onEveryBeat, SPEEDS, strumsOf, voicesOf } from './example.js';
import { chordAt } from './useScorePractice.js';

/** Where a piece ends: its last note, held. */
const endOf = (steps) => Math.max(...steps.map(({ beat, notes }) => beat + Math.max(...notes.map(({ beats }) => beats || 1))));

/**
 * The app playing the open score, from the bar that was reached. voices: what can be heard or muted, each with isOn; the
 * player's own part alone, until others are chosen.
 */
export function useExample(practice, { isChords, isEasy }) {
  const { score, choice, steps, shift, instrument, capo, chords, isLooping } = practice;
  const [example] = useState(createExample);
  const [speed, setSpeed] = useState('normal');
  const [chosen, setChosen] = useState(null); // ids of the voices that are on, once changed
  const [index, setIndex] = useState(null); // the step being played, or null
  const run = useRef(0);
  const all = useMemo(() => voicesOf(score, choice.part.isOnePlayer ? choice : null), [score, choice]);
  const voices = all.map((voice) => ({ ...voice, isOwn: isOwn(voice, choice), isOn: chosen ? chosen.includes(voice.id) : isOwn(voice, choice) }));
  const isOwnOff = !voices.some((voice) => voice.isOwn && voice.isOn);

  const stop = useCallback(() => { run.current += 1; example.stop(); setIndex(null); }, [example]);
  useEffect(() => () => { run.current += 1; example.close(); }, [example]);
  useEffect(() => stop, [stop, steps, choice, isChords, isEasy, isLooping, speed, chosen]); // what it plays has changed

  function play(at) {
    const bar = steps[at].measure;
    const first = steps.findIndex(({ measure }) => measure === bar);
    const { measures } = choice.part;
    const end = Math.max(endOf(steps), steps.at(-1).beat + 1);
    const notesOf = (step) => {
      const chord = chordAt(chords, step.beat);
      if (!chord) return step.notes.map(({ midi }) => midi);
      return instrument === 'piano' ? pianoKeys(chord) : soundingNotes(chordShape(chord, instrument, isEasy).frets, instrument).map((midi) => midi + capo);
    };
    const on = voices.filter(({ isOn }) => isOn);
    const strums = isOwnOff || !isChords ? [] : strumsOf(steps, notesOf, instrument);
    const others = () => eventsOf(score, on.filter((voice) => !voice.isOwn), { choice, shift, instrument });
    const inOrder = (all) => all.sort((a, b) => a.beat - b.beat);
    const isAsWritten = instrument === 'guitar' || instrument === 'piano';
    const events = isChords ? inOrder([...others(), ...(score.isSong ? onEveryBeat(strums) : strums)])
      : isAsWritten ? eventsOf(score, on, { choice, shift, instrument })
      : inOrder([...others(), ...(isOwnOff ? [] : lineOf(steps, instrument))]);
    const mine = (run.current += 1);
    setIndex(first);
    example.play({
      events, marks: steps.map(({ beat }) => beat), from: measures[bar].beat, to: isLooping ? measures[bar + 1]?.beat ?? end : end, isLooping,
      speed: SPEEDS[speed] * (score.tempo ?? SPEEDS.normal) / SPEEDS.normal, // a song has a speed of its own
      onStep: (next) => { if (run.current === mine) setIndex(next); },
      onEnd: () => { if (run.current === mine) setIndex(null); },
    });
  }

  const toggleVoice = (id) => {
    const on = voices.filter((voice) => (voice.id === id ? !voice.isOn : voice.isOn)).map((voice) => voice.id);
    if (on.length) setChosen(on);
  };
  const playNote = (midi) => example.sound(soundFor(instrument), midi);
  return { index, isPlaying: index !== null, play, stop, playNote, speed, setSpeed, voices, toggleVoice, isOwnOff };
}
