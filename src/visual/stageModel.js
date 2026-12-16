// The Experience stage as data: how loud it glows, which beat ripples are alive, where the beat clock dots sit.
// Pure, so the canvas component only draws what this returns.

export const RIPPLE_MS = 1400; // a beat ripple grows and fades over this long
export const MAX_RIPPLES = 8;
export const CLOCK_BEATS = 16; // dots round the beat clock: four bars of 4/4
const SILENT_DB = -60;
const LOUD_DB = -8;
const LEVEL_TAU_MS = 220; // the glow follows loudness this smoothly

/** Input RMS (0–1) as glow intensity 0–1, on a decibel scale so quiet music still shows. */
export function levelToIntensity(rms) {
  if (!(rms > 0)) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (db - SILENT_DB) / (LOUD_DB - SILENT_DB)));
}

/** Exponential smoothing over elapsed time, so the glow breathes instead of flickering. */
export function smoothToward(previous, target, elapsedMs) {
  const alpha = 1 - Math.exp(-Math.max(0, elapsedMs) / LEVEL_TAU_MS);
  return previous + (target - previous) * alpha;
}

export const NO_RIPPLES = Object.freeze({ ripples: Object.freeze([]), lastId: null });

/**
 * Ripples alive at `now` (ms, performance clock). A beat starts one ripple, once, when its flash time arrives;
 * expired ripples are dropped. state: { ripples: [{ id, color, born }], lastId }. Returns a new state, or the same
 * object when nothing changed.
 */
export function updateRipples(state, beat, now) {
  const alive = state.ripples.filter((ripple) => now - ripple.born < RIPPLE_MS);
  const isDue = Boolean(beat?.color) && beat.id !== state.lastId && (!Number.isFinite(beat.flashAt) || now >= beat.flashAt);
  if (!isDue) return alive.length === state.ripples.length ? state : { ...state, ripples: alive };
  const born = Number.isFinite(beat.flashAt) ? Math.max(beat.flashAt, now - RIPPLE_MS / 4) : now;
  return { ripples: [...alive, { id: beat.id, color: beat.color, born }].slice(-MAX_RIPPLES), lastId: beat.id };
}

/** How far a ripple has grown (0–1 of the stage radius) and how visible it still is (0–1). */
export function rippleShape(ripple, now) {
  const age = Math.min(1, Math.max(0, (now - ripple.born) / RIPPLE_MS));
  const eased = 1 - (1 - age) ** 3; // fast out, slow settle
  return { radius: 0.18 + 0.82 * eased, alpha: (1 - age) ** 1.6 };
}

/**
 * The last CLOCK_BEATS beats round a circle, newest at 12 o'clock going clockwise back in time:
 * [{ id, color, angle (radians, 0 = up), age (0 newest … 1 oldest) }].
 */
export function beatClock(beats) {
  const recent = beats.slice(-CLOCK_BEATS);
  return recent.map((beat, i) => {
    const back = recent.length - 1 - i;
    return { id: beat.id, color: beat.color, angle: (-back / CLOCK_BEATS) * 2 * Math.PI, age: back / (CLOCK_BEATS - 1) };
  });
}
