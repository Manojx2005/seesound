// Follows someone through a score at their own speed: it waits at each step until its notes are heard.
import { isStrumOfMany, judgeStrum, struckAlone } from './strumCheck.js';
import { isPresent, strangeNote, strengthOf } from './noteCheck.js';

const RIGHT_FRAMES = 2; // about 0.09 s of the right notes
const WRONG_FRAMES = 4; // about 0.17 s of the same other note: longer than an attack's noise
const AGAIN_FRAMES = 7; // the note before, played again: its own echo must be out of the way first
const SETTLE_SECONDS = 0.06; // the attack that finished a step does not begin the next
const ECHO_SECONDS = 0.2; // an attack this soon still belongs to the note that finished the step
const STEADY_SECONDS = 0.15; // by then the note that finished a step is at its full strength
const AGAIN_RISE = 1.5; // a note this much stronger than it had become was played again
const TOGETHER_SECONDS = 1; // a chord may be spread this far
const LAST_NOTES = 2; // earlier steps that may still ring

/** Whether a peak can be a note's own sound or one of its first overtones: of a low note, a phone hears only those. */
const isPartOf = (peak, midi) => [1, 2, 3, 4, 5].some((harmonic) => Math.abs(peak.pitch - midi - 12 * Math.log2(harmonic)) < 0.5);

const CLEAR_LEVEL = 0.3; // of the strongest peak
const RETURN_RISE = 1.2; // a note that came back is stronger than when it was gone
const JUDGED_SECONDS = 0.5; // by then a strum is known
const RING_SECONDS = 5; // strings that were strummed may sound this long
const NOTHING_WRONG = Object.freeze({ wrong: null, heardChord: null, isUnclear: false });
const START = Object.freeze({ index: 0, heard: Object.freeze([]), ...NOTHING_WRONG, isDone: false });

/**
 * steps: from stepsOf(). hear(frame) takes frames from createPitchFrames. get() is the view, the same object until it changes:
 * { index, heard (notes of this step heard so far), wrong (another note heard, or null), isDone, missed (steps not right at once),
 * heardChord (another chord strummed, or null), isUnclear (a strum that could not be told) }.
 * A step with `chord` (pitch classes) may be strummed instead: every strum is judged once, and its ringing moves nothing on.
 */
export function createFollower(steps) {
  const wanted = steps.map(({ notes }) => notes.map(({ midi }) => midi));
  const listeners = new Set();
  let view = { ...START, missed: [] };
  let since = -Infinity; // when this step began; the first may already be sounding
  let absent = new Map(); // notes of this step that were silent at some moment since it began, and how strong they still were
  let lastHeard = new Map();
  let counts = new Map();
  let strange = { midi: null, frames: 0 };
  let faded = new Map(); // the least strength each earlier note has had during this step
  let movedFrames = 0;
  let strummedAt = -Infinity; // the last strum of several strings
  let weakest = Infinity; // how far the note held over from the step before has died away

  function show(next) {
    view = { ...view, ...next };
    listeners.forEach((listener) => listener());
  }

  function goTo(index, time, change = {}) {
    since = time;
    absent = new Map();
    lastHeard = new Map();
    counts = new Map();
    strange = { midi: null, frames: 0 };
    faded = new Map();
    movedFrames = 0;
    weakest = Infinity;
    show({ index: Math.min(index, steps.length - 1), heard: [], ...NOTHING_WRONG, isDone: index >= steps.length, ...change });
  }

  const withMissed = () => (view.missed.includes(view.index) ? view.missed : [...view.missed, view.index]);

  /** Whether this step only repeats notes of the step before. */
  const isRepeat = (index) => index > 0 && wanted[index].every((midi) => wanted[index - 1].includes(midi));

  /** A repeated note without a clear attack (a voice, a flute): it swells again after dying away. */
  function isSwelling(peaks, notes, time) {
    if (time < since + STEADY_SECONDS) return false;
    const strength = notes.reduce((sum, midi) => sum + strengthOf(peaks, midi), 0);
    weakest = Math.min(weakest, strength);
    return strength > weakest * AGAIN_RISE;
  }

  /** Whether a note of an earlier step is clearly stronger than it had become. A fading note stays quiet, whatever noise comes. */
  function hasRisen(peaks, midi) {
    const strength = strengthOf(peaks, midi);
    faded.set(midi, Math.min(faded.get(midi) ?? Infinity, strength));
    return strength > faded.get(midi) * AGAIN_RISE;
  }

  /** The next step has come after this one's notes sounded: they were played too smoothly to hear them begin, not left out. */
  function hasMovedOn(peaks) {
    const next = wanted[view.index + 1];
    if (!next || isRepeat(view.index + 1) || !(isRepeat(view.index) || wanted[view.index].every((midi) => lastHeard.has(midi)))) return false;
    const fresh = next.filter((midi) => !wanted[view.index].includes(midi));
    return next.every((midi) => isPresent(peaks, midi)) && fresh.length > 0 && strangeNote(peaks, [...next, ...wanted[view.index]]) === null
      && fresh.some((midi) => strangeNote(peaks.filter((peak) => isPartOf(peak, midi)), wanted[view.index]) !== null);
  }

  /** Without an attack only a clear note is a new one: as a note fades, the room's noise shows faint peaks everywhere. */
  const isClear = (peaks, midi) => peaks.some((peak) => peak.level >= CLEAR_LEVEL && isPartOf(peak, midi));

  const hasReturned = (peaks, midi) => absent.has(midi) && (!isRepeat(view.index) || strengthOf(peaks, midi) > absent.get(midi) * RETURN_RISE);

  /** The next note has taken over: one repeated too smoothly to hear is over. */
  const isNextClear = (peaks) => (wanted[view.index + 1] ?? []).some((midi) => !wanted[view.index].includes(midi) && isClear(peaks.filter((peak) => Math.abs(peak.pitch - midi) < 0.5), midi));

  /** One strum, once it is known: the drawn chord moves on by one step, another one is named. */
  function hearStrum(strum, time) {
    const { chord } = steps[view.index];
    if (strum.struckAt <= since) return; // its note was heard already
    const alone = struckAlone(strum);
    const isWanted = alone !== null && wanted[view.index].length === 1 && Math.abs(alone - wanted[view.index][0]) < 0.5;
    if (isWanted && time - strummedAt < RING_SECONDS) { goTo(view.index + 1, time); return; } // one string, over others that still ring
    if (!isStrumOfMany(strum)) return;
    strummedAt = strum.struckAt;
    const verdict = judgeStrum(strum, chord);
    if (verdict === 'right') goTo(view.index + 1, time);
    else if (verdict === 'unclear') show({ ...NOTHING_WRONG, isUnclear: true });
    else show({ ...NOTHING_WRONG, heardChord: verdict, missed: withMissed() });
  }

  function hear({ time, peaks, attackAt, strum, struckAt }) {
    const isStrummable = !view.isDone && Boolean(steps[view.index].chord);
    if (strum && isStrummable) hearStrum(strum, time);
    if (isStrummable && time >= strummedAt && time - strummedAt < RING_SECONDS) return; // what rings on proves nothing
    if (view.isDone || !peaks.length) {
      if (!peaks.length && !view.isDone) wanted[view.index].forEach((midi) => absent.set(midi, 0));
      return;
    }
    const notes = wanted[view.index];
    const before = wanted.slice(Math.max(0, view.index - LAST_NOTES), view.index).flat();
    const present = notes.filter((midi) => isPresent(peaks, midi, before));
    notes.forEach((midi) => {
      const isHere = present.includes(midi);
      if (!isHere) absent.set(midi, Math.min(absent.get(midi) ?? Infinity, strengthOf(peaks, midi)));
      counts.set(midi, isHere ? (counts.get(midi) ?? 0) + 1 : 0);
      if (counts.get(midi) >= RIGHT_FRAMES) lastHeard.set(midi, time);
    });
    const isSwollen = isSwelling(peaks, notes, time);
    // Struck again, louder, and nothing right in it: then the note before is not ringing on, it was played again.
    const louder = new Set(before.filter((midi) => hasRisen(peaks, midi)));
    const ringing = attackAt > since + ECHO_SECONDS && !present.length ? before.filter((midi) => !louder.has(midi)) : before;
    const other = strangeNote(peaks, [...present, ...ringing]);
    strange = other === null ? { midi: null, frames: 0 } : { midi: other, frames: other === strange.midi ? strange.frames + 1 : 1 };

    const heard = notes.filter((midi) => time - (lastHeard.get(midi) ?? -Infinity) <= TOGETHER_SECONDS);
    const isSoft = isSwollen || heard.some((midi) => hasReturned(peaks, midi)); // begun without an attack
    const isFresh = attackAt > since + SETTLE_SECONDS || since === -Infinity || (isSoft && notes.some((midi) => isClear(peaks, midi))) || (heard.some((midi) => absent.has(midi)) && isNextClear(peaks));
    if (other === null && isFresh && heard.length === notes.length) { goTo(view.index + 1, time); return; }
    movedFrames = other !== null && hasMovedOn(peaks) ? movedFrames + 1 : 0;
    if (movedFrames >= RIGHT_FRAMES) { goTo(view.index + 2, time); return; } // this step, and the one that has just been heard
    const isWrong = strange.frames >= (before.includes(other) ? AGAIN_FRAMES : WRONG_FRAMES) && !notes.includes(other)
      && !(isStrummable && time - struckAt < JUDGED_SECONDS); // it may be a strum that is still being listened to
    const shown = isFresh ? heard : [];
    if (isWrong && view.wrong !== other) show({ heard: shown, ...NOTHING_WRONG, wrong: other, missed: withMissed() });
    else if (shown.length !== view.heard.length || shown.some((midi) => !view.heard.includes(midi))) show({ heard: shown });
  }

  return {
    hear,
    get: () => view,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    skip: () => { if (!view.isDone) goTo(view.index + 1, since, { missed: withMissed() }); },
    /** Plays on from a step; what was missed from there on is given another chance. */
    jump: (index) => goTo(index, since, { missed: view.missed.filter((missed) => missed < index) }),
    /** Listening began again: its clock starts from nothing. */
    resume: () => { since = -Infinity; strummedAt = -Infinity; strange = { midi: null, frames: 0 }; lastHeard = new Map(); weakest = Infinity; },
    restart: () => goTo(0, -Infinity, { missed: [] }),
  };
}
