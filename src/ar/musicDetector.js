// Tells music from background noise (a fan, traffic, people talking, a crowd) with the chord analysis the AR view
// already runs, so it costs nothing extra. Music keeps sounding clear chords and holds one for a while; noise rarely
// gives a clear chord, and speech jumps between pitches, so it never holds one. A fan or an air conditioner does hold
// one, as firmly as a one-chord song, but it has no pulse and its loudness never moves. Pure.

/**
 * windowSeconds: how much recent sound is judged.
 * minSeconds: no verdict before this much of the window has filled.
 * on / off: hysteresis, so the verdict doesn't flicker at the edge. Music turns on when BOTH shares reach `on`,
 * and off when either falls below `off`.
 *   clear: share of chord frames that are a clear chord
 *   hold: share of frames that are the window's most common clear chord
 * Tuned on phone-mic music against speech, babble, noise and claps: see eval/music_gate.mjs.
 */
export const MUSIC_GATE = Object.freeze({
  windowSeconds: 3,
  minSeconds: 1.5,
  on: Object.freeze({ clear: 0.55, hold: 0.3 }),
  off: Object.freeze({ clear: 0.35, hold: 0.18 }),
});

/**
 * A steady machine: over the last `windowSeconds`, one chord nearly all the time, no tempo, and flat loudness.
 * All three must agree, so any sign of life counts as music.
 *   still: share of clear frames on one chord root or its neighbour (a hum between two notes flips between them)
 *   spreadDb: loudness between the 10th and 90th percentile
 * A higher spreadDb catches unsteadier machines but darkens long one-chord pads heard through a phone.
 * Set on generated hums and rendered songs, clean and through a simulated cheap phone; not on real machines yet.
 */
export const MACHINE = Object.freeze({ windowSeconds: 8, still: 0.85, spreadDb: 1 });

const chordId = (chord) => `${chord.root}:${chord.quality}`;

/** The clear and hold shares of a window of frames ({ time, id|null }). */
export function windowShares(frames) {
  if (frames.length === 0) return { clear: 0, hold: 0 };
  const counts = new Map();
  let clear = 0;
  for (const frame of frames) {
    if (frame.id === null) continue;
    clear += 1;
    counts.set(frame.id, (counts.get(frame.id) ?? 0) + 1);
  }
  const top = counts.size > 0 ? Math.max(...counts.values()) : 0;
  return { clear: clear / frames.length, hold: top / frames.length };
}

const percentile = (sorted, p) => sorted[Math.round(p * (sorted.length - 1))];

/** True when the frames ({ root|null, level|null, hasTempo }) sound like a machine rather than music. */
export function isMachine(frames, rule = MACHINE) {
  if (frames.some((frame) => frame.hasTempo)) return false;
  const clear = frames.filter((frame) => frame.root !== null);
  if (clear.length === 0 || clear.some((frame) => frame.level === null)) return false;
  const roots = new Array(12).fill(0);
  for (const { root } of clear) roots[root] += 1;
  const still = Math.max(...roots.map((count, root) => count + roots[(root + 1) % 12])) / clear.length;
  const levels = clear.map((frame) => frame.level).sort((a, b) => a - b);
  return still >= rule.still && percentile(levels, 0.9) - percentile(levels, 0.1) <= rule.spreadDb;
}

/** The next verdict from the current one and the window's shares, with hysteresis. */
export function nextVerdict(isMusic, shares, gate = MUSIC_GATE) {
  if (isMusic) return shares.clear >= gate.off.clear && shares.hold >= gate.off.hold;
  return shares.clear >= gate.on.clear && shares.hold >= gate.on.hold;
}

/**
 * A detector fed with the tracker's 'chord' events (about ten a second) and 'tick' events (the tempo).
 * hear(chunk) takes the sound itself, before its events, for the loudness; without it nothing counts as a machine.
 * push(event) returns the verdict after it; shares() reports the latest shares (for the debug overlay and the eval).
 */
export function createMusicDetector(gate = MUSIC_GATE, machine = MACHINE) {
  let frames = [];
  let history = []; // the longer window, for machines
  let hasTempo = false;
  let energy = 0;
  let heard = 0;
  let isMusic = false;
  let last = { clear: 0, hold: 0 };

  function hear(chunk) {
    for (const sample of chunk) energy += sample * sample;
    heard += chunk.length;
  }

  function push(event) {
    if (event?.type === 'tick') hasTempo = event.bpm != null;
    if (event?.type !== 'chord' || !Number.isFinite(event.time)) return isMusic;
    const chord = event.chord?.isClear ? event.chord : null;
    const start = event.time - gate.windowSeconds;
    frames = [...frames.filter((f) => f.time > start), { time: event.time, id: chord ? chordId(chord) : null }];
    const level = heard > 0 ? 10 * Math.log10(energy / heard + 1e-12) : null;
    energy = 0;
    heard = 0;
    history = [...history.filter((f) => f.time > event.time - machine.windowSeconds), { time: event.time, root: chord ? chord.root : null, level, hasTempo }];
    const span = event.time - frames[0].time;
    if (span < gate.minSeconds) return isMusic;
    last = windowShares(frames);
    // Music already playing goes on through a still moment: only a whole window without life ends it.
    const isJudged = !isMusic || event.time - history[0].time >= machine.windowSeconds - 0.5;
    isMusic = nextVerdict(isMusic, last, gate) && !(isJudged && isMachine(history, machine));
    return isMusic;
  }

  function reset() {
    frames = [];
    history = [];
    hasTempo = false;
    energy = 0;
    heard = 0;
    isMusic = false;
    last = { clear: 0, hold: 0 };
  }

  return { hear, push, reset, shares: () => last, get isMusic() { return isMusic; } };
}
