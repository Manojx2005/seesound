// Listens to a whole performance without recent, then marks it. While it plays, the likeliest way through the score is kept up
// to date (Viterbi: stay on a step, go on, or leave some out), so a wrong or missing note does not stop it and any speed will do.
import { isPresent, soundShare, strangeNote, strengthOf, unexplained } from './noteCheck.js';
import { createStrumPath } from './strumPath.js';

const BEHIND = 12; // steps kept in view around the likeliest one
const AHEAD = 20;
const MOST_LEFT_OUT = 8; // steps left out at once
const COST = Object.freeze({ silence: 0.5, go: 0.6, goOnset: 0.15, leaveOut: 1.2, leaveOutEach: 0.5, stayOnRepeat: 0.4 });
const ONSET_SECONDS = 0.2; // the pitch of a new note is clear only some frames after its attack
const OCTAVES = [0, -12, 12]; // a guitar sounds an octave below its page
const OCTAVE_MARGIN = 0.15; // how much more of the sound another octave has to explain
const OCTAVE_FRAMES = 6;
const OCTAVE_STEPS = 4; // it has to be known by here; the room's noise can move the place on a little before the first note
const CLEAR_SHARE = 0.7; // of a frame, explained by the first note: less is the room or another note
const START_FRAMES = 4;
const QUIET = 0.4; // of the playing so far: weaker sound without a steady pitch is the room, which a phone turns up in a pause
const QUIET_WANTED = 0.1; // but a player's soft notes are weak too: sound with a note that is wanted here may be this weak
const SOFT_SECONDS = 1; // after an attack: in a long pause it is the room again
const LOUDEST_FALL = 0.995; // per frame
const STEADY = 0.3; // semitones
const DIP_FRAMES = 6;
const DIP = 1.25; // a note this much weaker for a moment was played again
const RISE = 1.15; // a note that may still ring from before has to grow by this much
const WRONG_RISE = 2; // and a note that is not wanted by this much, before it counts as played
const RISE_FRAMES = 5;
const LEAST_FRAMES = 3; // between two notes: one attack is not two notes
const FADED = 0.15; // of its greatest strength: the last note has died away
const RING_STEPS = 4; // earlier steps that may still ring
const RING_FRAMES = 4;
const RIGHT_FRAMES = 2;
const WRONG_FRAMES = 4;
const BACK_FRAMES = 8; // the place shown goes back only when that is sure
const END_QUIET_SECONDS = 1.5;
const END_SECONDS = 6; // on the last step this long: it is over, whatever sounds
const STRUM_END_SECONDS = 2.5; // after the last strum
const LAST_STEP_SECONDS = 1.5; // what follows the last note (talking, putting the instrument down) is not judged

const START = Object.freeze({ index: 0, heard: Object.freeze([]), wrong: null, isDone: false, isStarted: false, missed: Object.freeze([]) });

/** The share of steps that were right, 0 to 100. 100 is kept for a performance without a mistake. */
export const scoreOf = (total, missed) => Math.floor(100 * (total - missed) / total);

/**
 * The same shape as createFollower(), so either can be shown. missed is known at the end: after the last note has died away,
 * or when finish() is called; steps that were not reached count as missed.
 */
export function createPlayThrough(steps) {
  const written = steps.map(({ notes }) => notes.map(({ midi }) => midi));
  let wanted = written; // in the octave that is played, which the first note tells
  let early = []; // the frames until that is known
  let votes = [];
  const isRepeat = wanted.map((notes, i) => i > 0 && notes.every((midi) => wanted[i - 1].includes(midi)));
  const ringing = (i, count) => wanted.slice(Math.max(0, i - count), i).flat();
  const last = steps.length - 1;
  const strums = createStrumPath(steps);
  let strummedAt = null;
  const listeners = new Set();
  let view = START;
  let frames = []; // { time, peaks, attackAt, from, moves }; moves[k] is how many steps on `from + k` was reached from
  let costs = null; // { from, values, since } of the latest frame; since: the frame each step was come to
  let recent = []; // the latest frames, as they were heard
  let loudest = 0;
  let place = 0;
  let offset = 0;
  let behindFrames = 0;
  let arrivedAt = 0;
  let quietFrom = null;
  let hereFrames = 0;
  let strongest = 0; // the last step's notes

  function show(next) {
    view = { ...view, ...next };
    listeners.forEach((listener) => listener());
  }

  const strength = (notes, f) => notes.reduce((sum, midi) => sum + strengthOf(frames[f].peaks, midi), 0);

  /** Whether the notes of a step begin at about frame f. A repeated note needs an attack of its own, or to swell again after a dip. */
  function isOnset(i, f) {
    const { time, attackAt } = frames[f];
    if (!isRepeat[i]) return time - attackAt <= ONSET_SECONDS;
    if (f > 0 && attackAt > frames[f - 1].time) return true;
    if (f < DIP_FRAMES) return false;
    const now = strength(wanted[i], f);
    let dip = Infinity;
    for (let k = f - 1; k >= f - DIP_FRAMES; k -= 1) {
      const then = strength(wanted[i], k);
      if (now > DIP * dip && then > DIP * dip) return true;
      dip = Math.min(dip, then);
    }
    return false;
  }

  function misfit(i, peaks) {
    const before = ringing(i, 2);
    const present = wanted[i].filter((midi) => isPresent(peaks, midi, before)).length / wanted[i].length;
    return 1 - 0.6 * present - 0.4 * soundShare(peaks, [...wanted[i], ...before]);
  }

  /** One frame further along every way through the score. */
  function advance(frame) {
    const f = frames.length;
    const from = Math.max(0, place - BEHIND);
    const to = Math.min(last, place + AHEAD);
    const at = (i) => costs?.values[i - costs.from] ?? Infinity;
    const values = new Float64Array(to - from + 1);
    const moves = new Uint8Array(to - from + 1);
    const since = new Uint32Array(to - from + 1);
    const cameTo = (i) => costs?.since[i - costs.from] ?? 0;
    /** The same note again, by an attack that is not the one its step came with. */
    const isAgain = (i) => isRepeat[i] && f - cameTo(i - 1) >= LEAST_FRAMES && isOnset(i, f);
    frames.push({ ...frame, from, moves });
    const isSilent = !frame.peaks.length;
    for (let i = from; i <= to; i += 1) {
      let best = costs ? at(i) : (i === 0 ? 0 : COST.leaveOut + COST.leaveOutEach * i);
      if (costs) {
        if (i < last && isAgain(i + 1)) best += COST.stayOnRepeat;
        const next = at(i - 1) + ((isRepeat[i] ? isAgain(i) : isOnset(i, f)) ? COST.goOnset : COST.go);
        if (next < best) { best = next; moves[i - from] = 1; }
        for (let left = 1; left <= MOST_LEFT_OUT && i - left - 1 >= 0; left += 1) {
          const jump = at(i - left - 1) + COST.leaveOut + COST.leaveOutEach * left;
          if (jump < best) { best = jump; moves[i - from] = left + 1; }
        }
      }
      since[i - from] = moves[i - from] || !costs ? f : cameTo(i);
      values[i - from] = best + (isSilent ? COST.silence : misfit(i, frame.peaks));
    }
    costs = { from, values, since };
    return from + values.indexOf(Math.min(...values));
  }

  /** The first frame of each step on the likeliest way to `end`, or null for a step left out. */
  function wayTo(end) {
    const starts = new Array(steps.length).fill(null);
    let i = end;
    for (let f = frames.length - 1; f >= 0; f -= 1) {
      const move = frames[f].moves[i - frames[f].from];
      if (move > 0 || f === 0) starts[i] = f;
      i -= move;
    }
    return starts;
  }

  /** The other notes heard in some frames, with how many frames each. */
  function strangers(sounds, notes) {
    const counts = new Map();
    sounds.forEach(({ peaks }) => {
      const other = strangeNote(peaks, notes);
      if (other !== null) counts.set(other, (counts.get(other) ?? 0) + 1);
    });
    return counts;
  }

  /** How much a note grew when a step began: near 1 while it only rings on. Sound that `others` would make too is left out. */
  function growth(midi, start, sounds, others) {
    const own = ({ peaks }) => strengthOf(unexplained(peaks, others), midi);
    const least = Math.min(...frames.slice(Math.max(0, start - RISE_FRAMES), start + 2).map(own));
    return Math.max(...sounds.map(own)) / (least + 1e-9);
  }

  /** Between two equal notes the way through the score may change over anywhere, so the new attack is looked for in all of it. */
  function isPlayedAgain(i, from, end) {
    const until = i === last || isRepeat[i + 1] ? end : Math.max(from + 1, end - LEAST_FRAMES); // the attack of the next note comes before its pitch
    for (let f = from; f < Math.min(until, end); f += 1) if (isOnset(i, f)) return true;
    return false;
  }

  /** Whether step i was played right between two frames. before: the first frame of the step played before it. */
  function isRight(i, start, end, before) {
    if (isRepeat[i] && !isPlayedAgain(i, Math.max(start - 1, before + LEAST_FRAMES), end)) return false;
    const sounds = frames.slice(start, end).filter(({ peaks, time }) => peaks.length && (i < last || time - frames[start].time < LAST_STEP_SECONDS));
    if (!sounds.length) return false;
    const notes = wanted[i];
    const earlier = [...new Set(ringing(i, RING_STEPS))];
    const needed = Math.min(RIGHT_FRAMES, sounds.length);
    const isPlayed = (midi) => sounds.filter(({ peaks }) => isPresent(peaks, midi, earlier)).length >= needed
      && (isRepeat[i] || !earlier.includes(midi) || start === 0 || growth(midi, start, sounds, []) > RISE);
    if (!notes.every(isPlayed)) return false;
    // The next note may already sound in the last frames, and a wrong note before this one may still ring.
    const own = sounds.length > RING_FRAMES ? sounds.slice(0, -2) : sounds;
    const allowed = [...notes, ...earlier.filter((midi) => notes.includes(midi) || growth(midi, start, own, notes) < WRONG_RISE)];
    const left = strangers(frames.slice(Math.max(0, start - RING_FRAMES), start), allowed);
    const others = [...strangers(own, allowed)].filter(([midi]) => !left.has(midi)).map(([, count]) => count);
    return Math.max(0, ...others) < Math.max(WRONG_FRAMES, own.length / 3);
  }

  function mark() {
    if (!costs) return steps.map((_, i) => i);
    const starts = wayTo(place);
    let before = -1;
    return steps.flatMap((_, i) => {
      const start = starts[i];
      if (start === null) return [i];
      const end = starts.slice(i + 1).find((next) => next !== null) ?? frames.length;
      const isGood = isRight(i, start, end, before);
      before = start;
      return isGood ? [] : [i];
    });
  }

  /** The way through the score begins again. */
  function forget() {
    hereFrames = 0;
    frames = [];
    costs = null;
    place = 0;
    behindFrames = 0;
    quietFrom = null;
    strongest = 0;
  }

  function finish() {
    if (!view.isDone) show({ isDone: true, missed: strums.isStrummed() ? strums.missed() : mark() });
  }

  /**
   * The octave of the first note, once it has been heard clearly for some frames: the one that explains the most of the sound.
   * The one on the page needs no proof, as a note's overtones are its octaves' as well. All that was heard is then followed anew.
   */
  function findOctave(frame) {
    if (early === null || place > OCTAVE_STEPS) { early = null; return; }
    early.push(frame);
    const shares = OCTAVES.map((by) => {
      const notes = written[0].map((midi) => midi + by);
      return notes.every((midi) => isPresent(frame.peaks, midi)) ? soundShare(frame.peaks, notes) : 0;
    });
    if (Math.max(...shares) < CLEAR_SHARE) return;
    votes.push(shares);
    if (votes.length < OCTAVE_FRAMES) return;
    const [asWritten, ...others] = OCTAVES.map((_, k) => votes.reduce((sum, vote) => sum + vote[k], 0) / votes.length);
    const best = others.indexOf(Math.max(...others));
    const sounds = early;
    early = null;
    if (others[best] < asWritten + OCTAVE_MARGIN) return;
    wanted = written.map((notes) => notes.map((midi) => midi + OCTAVES[best + 1]));
    forget();
    sounds.forEach(track);
  }

  /** Whether playing has begun: the first note, or any one note, stays for some frames. Noise changes from frame to frame. */
  function isPlaying() {
    if (recent.length < START_FRAMES) return false;
    if (recent.every(({ peaks }) => wanted[0].some((midi) => isPresent(peaks, midi)))) return true;
    const heard = recent.map(({ peaks }) => strangeNote(peaks, []));
    return heard[0] !== null && heard.every((midi) => midi === heard[0]);
  }

  function hear(sound) {
    if (view.isDone) return;
    const frame = { ...sound, time: sound.time + offset, attackAt: sound.attackAt + offset };
    recent = [...recent, frame].slice(-START_FRAMES);
    if (frame.strum) { strums.hear(frame.strum); strummedAt = frame.time; }
    if (strums.isStrummed()) { followStrums(frame.time); return; }
    if (view.isStarted) follow(frame);
    else if (isPlaying()) recent.forEach(follow);
  }

  /** The frame, without its peaks when they are only the room's noise. */
  function withoutRoom(frame) {
    const top = frame.peaks.reduce((most, peak) => (peak.amplitude > (most?.amplitude ?? 0) ? peak : most), null);
    const isSteady = Boolean(top) && recent.length === START_FRAMES && recent.every(({ peaks }) => peaks.some(({ pitch }) => Math.abs(pitch - top.pitch) < STEADY));
    const isWanted = frame.time - frame.attackAt < SOFT_SECONDS && wanted.slice(Math.max(0, place - 1), place + 3).flat().some((midi) => isPresent(frame.peaks, midi));
    if (!isSteady && (top?.amplitude ?? 0) < (isWanted ? QUIET_WANTED : QUIET) * loudest) return { ...frame, peaks: [] };
    loudest = Math.max(loudest * LOUDEST_FALL, top?.amplitude ?? 0);
    return frame;
  }

  /** Strummed, the strums alone tell where the song is: their ringing says little. */
  function followStrums(time) {
    const reached = strums.place();
    if (reached !== view.index || !view.isStarted) show({ index: reached, isStarted: true });
    if (reached === last && time - strummedAt > STRUM_END_SECONDS) finish();
  }

  function follow(sound) {
    const frame = withoutRoom(sound);
    track(frame);
    findOctave(frame);
  }

  function track(frame) {
    const likeliest = advance(frame);
    behindFrames = likeliest < place ? behindFrames + 1 : 0;
    if (likeliest > place || behindFrames >= BACK_FRAMES) { place = likeliest; arrivedAt = frame.time; behindFrames = 0; quietFrom = null; }
    if (place !== view.index || !view.isStarted) show({ index: place, isStarted: true });
    if (place < last) return;
    const now = strength(wanted[last], frames.length - 1);
    strongest = Math.max(strongest, now);
    const isHere = now > FADED * strongest && wanted[last].some((midi) => isPresent(frame.peaks, midi));
    hereFrames = isHere ? hereFrames + 1 : 0;
    if (hereFrames >= START_FRAMES) quietFrom = null;
    else if (!isHere) quietFrom ??= frame.time;
    if (frame.time - arrivedAt > END_SECONDS || (quietFrom !== null && frame.time - Math.max(arrivedAt, quietFrom) > END_QUIET_SECONDS)) finish();
  }

  return {
    hear,
    finish,
    get: () => view,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    /** Listening began again: its clock starts from nothing, so it is carried on from here. */
    resume: () => { offset = frames.at(-1)?.time ?? 0; recent = []; },
    restart() {
      wanted = written;
      early = [];
      votes = [];
      offset = 0;
      recent = [];
      loudest = 0;
      forget();
      strums.restart();
      strummedAt = null;
      show(START);
    },
  };
}
