// Tells music from background noise (a fan, traffic, people talking, a crowd) with the chord analysis the AR view
// already runs, so it costs nothing extra. Music keeps sounding clear chords and holds one for a while; noise rarely
// gives a clear chord, and speech jumps between pitches, so it never holds one. Pure.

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

/** The next verdict from the current one and the window's shares, with hysteresis. */
export function nextVerdict(isMusic, shares, gate = MUSIC_GATE) {
  if (isMusic) return shares.clear >= gate.off.clear && shares.hold >= gate.off.hold;
  return shares.clear >= gate.on.clear && shares.hold >= gate.on.hold;
}

/**
 * A detector fed with the tracker's 'chord' events (about ten a second).
 * push(event) returns the verdict after it; shares() reports the latest shares (for the debug overlay and the eval).
 */
export function createMusicDetector(gate = MUSIC_GATE) {
  let frames = [];
  let isMusic = false;
  let last = { clear: 0, hold: 0 };

  function push(event) {
    if (event?.type !== 'chord' || !Number.isFinite(event.time)) return isMusic;
    const chord = event.chord?.isClear ? event.chord : null;
    const start = event.time - gate.windowSeconds;
    frames = [...frames.filter((f) => f.time > start), { time: event.time, id: chord ? chordId(chord) : null }];
    const span = event.time - frames[0].time;
    if (span < gate.minSeconds) return isMusic;
    last = windowShares(frames);
    isMusic = nextVerdict(isMusic, last, gate);
    return isMusic;
  }

  function reset() {
    frames = [];
    isMusic = false;
    last = { clear: 0, hold: 0 };
  }

  return { push, reset, shares: () => last, get isMusic() { return isMusic; } };
}
