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
// A guitar sounds an octave below its page, and few files say so: the right letters in another octave are right.
// Strings ring on for seconds, and their overtones look like notes. Only what was not there before the last attack, or is
// clearly stronger than it was, has been played.
const KEPT_SECONDS = 0.6;
const GONE_SECONDS = 0.15; // not heard for this long before the attack: it had died away
const NEW_RISE = 1.3;
const LEAST_RISE = 1.02; // of the wanted note, when it was an overtone of the one before: what only rings on gets weaker
const LEAD_SECONDS = 0.15; // a note that begins without an attack was already there when the step before it was found right
const SAME = 0.45; // semitones
const STRUCK_LEVEL = 0.15;
const LOW_ALONE = 63; // a note by itself is known by its overtones up to here; in a chord they are shared, so only the lower ones are
const FADED_SHARE = 0.25; // of the wanted note: what is left of the rest of a note that has been let go
const HELD_SECONDS = 0.1; // a single note is heard now, not a while ago
const OCTAVE_FRAMES = 10; // the right letter in another octave is given this long to be made out
const OCTAVES = Object.freeze([0, -12, 12]);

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
 * { index, heard (notes of this step heard so far, as the steps have them), wrong (another note heard, in their octave, or null), isDone, missed (steps not right at once),
 * heardChord (another chord strummed, or null), isUnclear (a strum that could not be told) }.
 * A step with `chord` (pitch classes) may be strummed instead: every strum is judged once, and its ringing moves nothing on.
 * With mayRepeat only strums count of a step with a chord, and playing the step before again is no mistake.
 */
export function createFollower(steps) {
  const written = steps.map(({ notes }) => notes.map(({ midi }) => midi));
  let wanted = written; // in the octave that is played
  let octave = 0; // semitones from the written notes to those
  let elsewhere = { octave: 0, frames: 0 }; // another octave in which this step is heard
  let past = []; // the frames of the last seconds
  let mistakeAt = -Infinity; // the attack of the last wrong note: after it, the right one has to be played
  const listeners = new Set();
  let view = { ...START, missed: [] };
  let since = -Infinity; // when this step began; the first may already be sounding
  let absent = new Map(); // notes of this step that were silent at some moment since it began, and how strong they still were
  let lastHeard = new Map();
  let counts = new Map();
  let clearly = new Set(); // notes of this step that stood out for some frames, whatever else sounded
  let strange = { midi: null, frames: 0 };
  let faded = new Map(); // the least strength each earlier note has had during this step
  let movedFrames = 0;
  let strummedAt = -Infinity; // the last strum of several strings
  let weakest = Infinity; // how far the note held over from the step before has died away
  let played = []; // the steps before this one, as they were played: they may still ring
  let isLooping = false; // one bar over and over

  function show(next) {
    view = { ...view, ...next };
    listeners.forEach((listener) => listener());
  }

  function goTo(index, time, change = {}) {
    since = time;
    absent = new Map();
    lastHeard = new Map();
    counts = new Map();
    clearly = new Set();
    strange = { midi: null, frames: 0 };
    faded = new Map();
    movedFrames = 0;
    elsewhere = { octave: 0, frames: 0 };
    weakest = Infinity;
    show({ index: Math.min(index, steps.length - 1), heard: [], ...NOTHING_WRONG, isDone: index >= steps.length, ...change });
  }

  /** The step after one: in a loop, the end of a bar is followed by its beginning. */
  function nextOf(index) {
    const bar = steps[index]?.measure;
    return !isLooping || steps[index + 1]?.measure === bar ? index + 1 : steps.findIndex(({ measure }) => measure === bar);
  }

  /** On from this step, or past the next one as well. A bar that begins again is marked anew. */
  function advance(time, { count = 1, missed = view.missed } = {}) {
    const from = view.index;
    let index = from;
    for (let i = 0; i < count; i += 1) {
      played = [...played, index].slice(-LAST_NOTES);
      index = nextOf(index);
    }
    goTo(index, time, { missed: index > from ? missed : missed.filter((i) => steps[i].measure !== steps[index].measure) });
  }

  const withMissed = () => (view.missed.includes(view.index) ? view.missed : [...view.missed, view.index]);

  /** Whether a step only repeats notes of the one played before it. */
  const isRepeatOf = (index, before) => before !== undefined && wanted[index].every((midi) => wanted[before].includes(midi));
  const isRepeat = () => isRepeatOf(view.index, played.at(-1));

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
    const next = wanted[nextOf(view.index)];
    if (!next || isRepeatOf(nextOf(view.index), view.index) || !(isRepeat() || wanted[view.index].every((midi) => clearly.has(midi)))) return false;
    const fresh = next.filter((midi) => !wanted[view.index].includes(midi));
    return next.every((midi) => isPresent(peaks, midi)) && fresh.length > 0 && strangeNote(peaks, [...next, ...wanted[view.index]]) === null
      && fresh.some((midi) => strangeNote(peaks.filter((peak) => isPartOf(peak, midi)), wanted[view.index]) !== null);
  }

  /** Without an attack only a clear note is a new one: as a note fades, the room's noise shows faint peaks everywhere. */
  const isClear = (peaks, midi) => peaks.some((peak) => peak.level >= CLEAR_LEVEL && isPartOf(peak, midi));

  const hasReturned = (peaks, midi) => absent.has(midi) && (!isRepeat() || strengthOf(peaks, midi) > absent.get(midi) * RETURN_RISE);

  /** How strong a pitch last was before the sound that is judged now began. */
  function strengthBefore(pitch, from) {
    for (let i = past.length - 1; i >= 0; i -= 1) {
      if (past[i].time > from) continue;
      if (past[i].time < from - GONE_SECONDS) return 0;
      const own = past[i].peaks.reduce((most, peak) => (Math.abs(peak.pitch - pitch) < SAME ? Math.max(most, peak.amplitude) : most), 0);
      if (own > 0) return own;
    }
    return 0;
  }

  const newPeaks = (peaks, from, rise = NEW_RISE) => peaks.filter((peak) => peak.amplitude > rise * strengthBefore(peak.pitch, from));

  /** Whether a note was played itself: what a ringing string or the room shows of it does not grow. Of a low note, a phone hears the overtones only. */
  const isStruck = (fresh, midi) => fresh.some((peak) => peak.level >= STRUCK_LEVEL && (midi < LOW_ALONE ? isPartOf(peak, midi) : Math.abs(peak.pitch - midi) < 0.5));

  /** Whether a note cannot be the overtone of an earlier one: what else that one would show is gone. A phone evens out how loud things are, so growth alone does not tell. */
  function standsAlone(peaks, midi, before) {
    const level = (pitch) => peaks.reduce((most, peak) => (Math.abs(peak.pitch - pitch) < SAME ? Math.max(most, peak.level) : most), 0);
    const own = level(midi);
    return own > 0 && before.filter((other) => other !== midi && isPartOf({ pitch: midi }, other)).every((other) => [1, 2, 3, 4, 5]
      .map((harmonic) => ({ pitch: other + 12 * Math.log2(harmonic) })).filter((part) => !isPartOf(part, midi)).every((part) => level(part.pitch) < FADED_SHARE * own));
  }

  function playIn(next) {
    octave = next;
    wanted = written.map((notes) => notes.map((midi) => midi + octave));
  }

  /**
   * The other octave in which this note sounds, and nothing else, or null. One that may still ring from before proves nothing,
   * and a chord with a string missed is much like the same chord in another octave, so only single notes tell.
   */
  function otherOctave(peaks, fresh, before) {
    if (written[view.index].length > 1) return null;
    return OCTAVES.find((by) => {
      const notes = written[view.index].map((midi) => midi + by);
      return by !== octave && !notes.some((midi) => before.includes(midi)) && notes.every((midi) => isPresent(peaks, midi, before, LOW_ALONE) && isStruck(fresh, midi)) && strangeNote(fresh, notes) === null;
    }) ?? null;
  }

  /** The next note has taken over: one repeated too smoothly to hear is over. */
  const isNextClear = (peaks) => (wanted[nextOf(view.index)] ?? []).some((midi) => !wanted[view.index].includes(midi) && isClear(peaks.filter((peak) => Math.abs(peak.pitch - midi) < 0.5), midi));

  /** One strum, once it is known: the drawn chord moves on by one step, another one is named. */
  function hearStrum(strum, time) {
    const { chord, mayRepeat } = steps[view.index];
    if (strum.struckAt <= since) return; // its note was heard already
    const alone = struckAlone(strum);
    const isWanted = alone !== null && wanted[view.index].length === 1 && Math.abs(alone - wanted[view.index][0]) < 0.5;
    if (isWanted && time - strummedAt < RING_SECONDS) { advance(time); return; } // one string, over others that still ring
    if (!isStrumOfMany(strum)) return;
    strummedAt = strum.struckAt;
    const verdict = judgeStrum(strum, chord);
    if (verdict === 'right') advance(time);
    else if (mayRepeat && played.length && judgeStrum(strum, steps[played.at(-1)].chord) === 'right') return; // the chord before, strummed on
    else if (verdict === 'unclear') show({ ...NOTHING_WRONG, isUnclear: true });
    else show({ ...NOTHING_WRONG, heardChord: verdict, missed: withMissed() });
  }

  function hear({ time, peaks, attackAt, strum, struckAt }) {
    const isStrummable = !view.isDone && Boolean(steps[view.index].chord);
    if (strum && isStrummable) hearStrum(strum, time);
    if (isStrummable && time >= strummedAt && time - strummedAt < RING_SECONDS) return; // what rings on proves nothing
    if (isStrummable && steps[view.index].mayRepeat) return; // a chord by itself: its three notes add up out of others' overtones
    if (view.isDone || !peaks.length) {
      if (!peaks.length && !view.isDone) wanted[view.index].forEach((midi) => absent.set(midi, 0));
      return;
    }
    const notes = wanted[view.index];
    const before = played.flatMap((index) => wanted[index]);
    const isChord = notes.length > 1; // struck together, so all of it is judged by all that sounds
    const isJudged = isStrummable && time - struckAt < JUDGED_SECONDS; // it may be a strum that is still being listened to
    const fresh = isChord ? peaks : newPeaks(peaks, Math.max(attackAt, since - LEAD_SECONDS));
    /** The new sound that can prove a wanted note: one that is an overtone of a note before it has to grow after this step began. */
    const isAttacked = attackAt > since + SETTLE_SECONDS && attackAt > mistakeAt;
    const isOvertone = !isChord && notes.some((midi) => before.some((other) => isPartOf({ pitch: midi }, other)));
    const proof = !isOvertone ? fresh
      : !before.includes(notes[0]) && standsAlone(peaks, notes[0], before) ? peaks
      : newPeaks(peaks, isAttacked ? attackAt : since, isAttacked ? LEAST_RISE : NEW_RISE);
    past = [...past.filter((frame) => time - frame.time < KEPT_SECONDS), { time, peaks }];
    const present = notes.filter((midi) => isPresent(peaks, midi, before, isChord ? undefined : LOW_ALONE) && (isChord || isRepeat() || isStruck(proof, midi)));
    notes.forEach((midi) => {
      const isHere = present.includes(midi);
      if (!isHere) absent.set(midi, Math.min(absent.get(midi) ?? Infinity, strengthOf(peaks, midi)));
      counts.set(midi, isHere ? (counts.get(midi) ?? 0) + 1 : 0);
      if (counts.get(midi) >= RIGHT_FRAMES) lastHeard.set(midi, time);
      if (counts.get(midi) >= RIGHT_FRAMES && (isChord || isClear(peaks, midi))) clearly.add(midi);
    });
    const isSwollen = isSwelling(peaks, notes, time);
    // Struck again, louder, and nothing right in it: then the note before is not ringing on, it was played again.
    const louder = new Set(before.filter((midi) => hasRisen(peaks, midi)));
    const ringing = attackAt > since + ECHO_SECONDS && !present.length ? before.filter((midi) => !louder.has(midi)) : before;
    const other = strangeNote(isJudged ? peaks : fresh, [...present, ...ringing]); // the strings of a strum come one after another
    strange = other === null ? { midi: null, frames: 0 } : { midi: other, frames: other === strange.midi ? strange.frames + 1 : 1 };

    const heard = notes.filter((midi) => time - (lastHeard.get(midi) ?? -Infinity) <= (isChord ? TOGETHER_SECONDS : HELD_SECONDS));
    const hasBegun = !isChord && !isOvertone && !before.includes(notes[0]) && strengthBefore(notes[0], since - LEAD_SECONDS) === 0; // just before its step did
    const isSoft = isSwollen || heard.some((midi) => hasBegun || hasReturned(peaks, midi)); // begun without an attack
    const isFresh = isAttacked || since === -Infinity || (isSoft && notes.some((midi) => isClear(isRepeat() ? peaks : proof, midi))) || (heard.some((midi) => absent.has(midi)) && isNextClear(peaks));
    if (other === null && isFresh && heard.length === notes.length) { advance(time); return; }
    const by = isFresh && other !== null && !isJudged ? otherOctave(peaks, fresh, before) : null;
    elsewhere = by === null ? { octave: 0, frames: 0 } : { octave: by, frames: by === elsewhere.octave ? elsewhere.frames + 1 : 1 };
    const isSameLetter = !isChord && other !== null && (other - notes[0]) % 12 === 0;
    if (elsewhere.frames >= WRONG_FRAMES) { playIn(by); advance(time); return; }
    movedFrames = other !== null && hasMovedOn(peaks) ? movedFrames + 1 : 0;
    if (movedFrames >= RIGHT_FRAMES) { advance(time, { count: 2 }); return; } // this step, and the one that has just been heard
    const isWrong = by === null && strange.frames >= (isSameLetter ? OCTAVE_FRAMES : before.includes(other) ? AGAIN_FRAMES : WRONG_FRAMES) && !notes.includes(other) && !isJudged
      && !(steps[view.index].mayRepeat && before.includes(other)); // the root before, played on
    const shown = isFresh ? heard.map((midi) => midi - octave) : [];
    if (isWrong && view.wrong !== other - octave) { mistakeAt = isChord ? -Infinity : attackAt; show({ heard: shown, ...NOTHING_WRONG, wrong: other - octave, missed: withMissed() }); }
    else if (shown.length !== view.heard.length || shown.some((midi) => !view.heard.includes(midi))) show({ heard: shown });
  }

  return {
    hear,
    get: () => view,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    skip: () => { if (!view.isDone) advance(since, { missed: withMissed() }); },
    /** Plays on from a step; what was missed from there on is given another chance. */
    jump(index) {
      played = Array.from({ length: LAST_NOTES }, (_, i) => index - LAST_NOTES + i).filter((i) => i >= 0);
      goTo(index, since, { missed: view.missed.filter((missed) => missed < index) });
    },
    /** Whether the bar that is played begins again at its end. */
    loop: (next) => { isLooping = next; },
    /** Listening began again: its clock starts from nothing. */
    resume: () => { since = -Infinity; strummedAt = -Infinity; strange = { midi: null, frames: 0 }; lastHeard = new Map(); weakest = Infinity; past = []; mistakeAt = -Infinity; },
    restart: () => { playIn(0); played = []; goTo(0, -Infinity, { missed: [] }); },
  };
}
