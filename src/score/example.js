// The example: a score played by the app, with any of its instruments left out. A file says who plays what, so each can be heard alone.
import { soundFor } from '../learn/instruments.js';
import { createSounds, soundOf } from './instrumentSounds.js';
import { guessSound } from './soundsAs.js';
import { stepsOf } from './readScore.js';

export const SPEEDS = Object.freeze({ slow: 56, normal: 84, fast: 116 }); // beats a minute
const AHEAD_SECONDS = 0.35; // notes are handed to the sound card this long before they are due
const TICK_MS = 60;
const FIRST_SECONDS = 0.12;
const SLACK = 0.01; // beats
const STRUM_SWEEP = 0.014; // seconds from string to string

/** What can be heard or muted by itself: every instrument, or for one instrument on two staves each hand. one: the choice of all of it for one player, when that is played. */
export function voicesOf(score, one = null) {
  if (score.parts.length > 1) return [...(one ? [one] : []), ...score.parts.map((part, index) => ({ id: String(index), part, index, staff: null }))];
  const [part] = score.parts;
  const hands = part.clefs.length === 2 ? [0, 1].filter((staff) => stepsOf(part, staff).length) : [];
  return hands.length === 2 ? hands.map((staff) => ({ id: `0:${staff}`, part, index: 0, staff })) : [{ id: '0', part, index: 0, staff: null }];
}

/** Whether a voice is (a hand of) what the player plays. */
export const isOwn = (voice, choice) => voice.index === choice.index && (voice.staff === null || choice.staff === null || voice.staff === choice.staff);

/**
 * The notes to sound: [{ beat, beats, midis, sound }], in order. shift: how far the player's own part is from its page;
 * every other part is guessed from its name.
 */
export function eventsOf(score, voices, { choice, shift, instrument }) {
  return voices.flatMap(({ part, index, staff }) => {
    const by = index === choice.index ? shift : guessSound(part, { isPrinted: Boolean(score.isPrinted) })?.shift ?? 0;
    const sound = soundOf(part.name, index === choice.index ? soundFor(instrument) : 'piano');
    return stepsOf(part, staff).flatMap(({ beat, notes }) => notes.map(({ midi, beats }) => ({ beat, beats, midis: [midi + by], sound })));
  }).sort((a, b) => a.beat - b.beat);
}

/** The drawn chord strummed at every step, as practice wants it. notesOf(step) → MIDI notes, low to high. */
export const strumsOf = (steps, notesOf, instrument) => steps.map((step, i) => ({
  beat: step.beat, beats: Math.max(0.5, (steps[i + 1]?.beat ?? step.beat + 2) - step.beat), midis: notesOf(step), sound: soundFor(instrument),
}));

/** The player's own notes as the instrument plays them, where they are not simply the page's. */
export const lineOf = (steps, instrument) => steps.flatMap(({ beat, notes }) => notes.map(({ midi, beats }) => ({ beat, beats: beats || 1, midis: [midi], sound: soundFor(instrument) })));

/** The chord strummed on every beat, as a song without a sheet is played. */
export const onEveryBeat = (strums) => strums.flatMap((strum) => Array.from({ length: Math.max(1, Math.round(strum.beats)) }, (_, i) => ({ ...strum, beat: strum.beat + i, beats: 1 })));

/**
 * Plays events from one beat to another. marks: the beats of the steps, so onStep(index) can say where it is. isLooping:
 * over and over, until stop(). onEnd is called when it came to its end by itself.
 */
export function createExample(makeContext = () => new AudioContext()) {
  let ctx = null;
  let sounds = null;
  let timer = null;

  function halt() {
    clearInterval(timer);
    timer = null;
    sounds?.stop();
  }

  return {
    async play({ events, marks, from, to, speed, isLooping = false, onStep, onEnd }) {
      halt();
      ctx ??= makeContext();
      sounds ??= createSounds(ctx);
      if (ctx.state === 'suspended') await ctx.resume();
      const beatSeconds = 60 / speed;
      const due = events.filter(({ beat }) => beat >= from - SLACK && beat < to - SLACK);
      let start = ctx.currentTime + FIRST_SECONDS; // when `from` sounds
      let next = 0;
      let shown = null;
      const tick = () => {
        const now = ctx.currentTime;
        while (true) {
          if (next === due.length && isLooping && due.length && start + (to - from) * beatSeconds < now + AHEAD_SECONDS) { start += (to - from) * beatSeconds; next = 0; }
          if (next === due.length) break;
          const { beat, beats, midis, sound } = due[next];
          const at = start + (beat - from) * beatSeconds;
          if (at > now + AHEAD_SECONDS) break;
          midis.forEach((midi, i) => sounds.play(sound, midi, Math.max(now, at) + (midis.length > 1 ? i * STRUM_SWEEP : 0), Math.min(beats, to - beat) * beatSeconds));
          next += 1;
        }
        const length = (to - from) * beatSeconds;
        const passed = now - start;
        const beat = from + (passed < 0 && isLooping && shown !== null ? passed + length : passed) / beatSeconds; // the next round may be prepared already
        const index = marks.findLastIndex((mark) => mark <= beat + SLACK && mark >= from - SLACK && mark < to - SLACK);
        if (index >= 0 && index !== shown) { shown = index; onStep(index); }
        if (!isLooping && passed >= length) { halt(); onEnd(); }
      };
      timer = setInterval(tick, TICK_MS);
      tick();
    },
    /** Called straight from a tap: an iPhone lets a page sound only then, and notes come later. */
    wake() {
      try {
        ctx ??= makeContext();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      } catch { /* no sound on this device: the page works without */ }
    },
    /** One note by itself. */
    async sound(sound, midi) {
      ctx ??= makeContext();
      sounds ??= createSounds(ctx);
      if (ctx.state === 'suspended') await ctx.resume();
      sounds.play(sound, midi, ctx.currentTime + 0.02, 0.9);
    },
    stop: halt,
    close() { halt(); ctx?.close(); ctx = null; sounds = null; },
  };
}
