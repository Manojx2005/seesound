// Screen effects for the AR camera view (design: "Effects on the screen" on the SeeSound AR canvas).
// Pure: the effect table, what the shader is told each frame, overlay positions, and the saved settings.

export const EFFECTS = Object.freeze(['off', 'prism', 'glitch', 'dream', 'kaleido']);
/** The four effects of the design, shown in the bar on the camera screen ('off' lives in the settings). */
export const EFFECT_MODES = Object.freeze(EFFECTS.filter((id) => id !== 'off'));
export const DEFAULT_EFFECT = 'prism';

/**
 * Where the music comes from, and so where the effects go:
 *   band:    the players (stage light aimed at them)
 *   speaker: a speaker in the room, e.g. a presentation (effects over the whole view)
 *   device:  this phone or computer itself, e.g. Spotify or YouTube Music playing on it (effects over the whole view,
 *            no stage light: there is no stage to light)
 */
export const TARGETS = Object.freeze(['band', 'speaker', 'device']);
export const DEFAULT_TARGET = 'band';

/** Sources whose music comes out of this device itself: they count as the 'device' target whatever is chosen. */
const DEVICE_SOURCES = new Set(['song', 'computer']);

/** The target in effect: a song or this computer's sound is always music from the device. */
export const effectiveTarget = (target, source) => (DEVICE_SOURCES.has(source) ? 'device' : target);

/** The stage light (beams, haze, floor) belongs to a band or a room; music from the device gets none. */
export const hasStageLight = (target) => target !== 'device';

/** One beat of the design's demo (89 bpm). Used for the zoom pulse when a beat arrives. */
export const PULSE_MS = 675;
const PULSE_ZOOM = 0.05; // the picture breathes from 105 % back to 100 % on each beat

/** Bottom 30 % of the frame is the crowd by default (heads in front of the camera). */
export const DEFAULT_CROWD_LINE = 0.7;
export const CROWD_LINE_RANGE = Object.freeze([0.3, 0.95]);

// Each effect as shader settings. split: red/cyan drift in CSS px; bloom, echo (dream), kaleido, glitch: 0–1 strengths;
// base: how much of the live picture stays under the dream echo; grain: film grain strength.
const SHADER = Object.freeze({
  off: { split: 0, bloom: 0, glitch: 0, dream: 0, kaleido: 0, grain: 0, base: 1 },
  prism: { split: 5, bloom: 0.55, glitch: 0, dream: 0, kaleido: 0, grain: 0.25, base: 1 },
  glitch: { split: 9, bloom: 0, glitch: 1, dream: 0, kaleido: 0, grain: 0.45, base: 1 },
  dream: { split: 0, bloom: 0.9, glitch: 0, dream: 1, kaleido: 0, grain: 0.18, base: 0.8 },
  kaleido: { split: 0, bloom: 0.4, glitch: 0, dream: 0, kaleido: 1, grain: 0.2, base: 1 },
});

// Light leaks (Prism and Dream only): two soft coloured glows drifting at the corners.
const LEAKS = Object.freeze({
  prism: ['rgba(255,63,210,.75)', 'rgba(63,240,255,.6)'],
  dream: ['rgba(255,180,230,.8)', 'rgba(160,140,255,.7)'],
});

/** Shader settings for an effect; unknown names get the default effect. */
export function shaderSettings(effect) {
  return SHADER[effect] ?? SHADER[DEFAULT_EFFECT];
}

/** The two light-leak colours for an effect, or null when it has none. */
export function leakColors(effect) {
  return LEAKS[effect] ?? null;
}

export const isEffect = (value) => EFFECTS.includes(value);
export const isTarget = (value) => TARGETS.includes(value);

// Positions as fractions of the view, taken from the design's phone frame (390 × 844). The landscape and tablet
// frames use the same fractions, so one table fits every screen and orientation.
const STREAK_COLORS = ['#ff3fd2', '#3ff0ff', '#ffc23f', '#3ff0ff', '#ff3fd2'];
export const STREAKS = Object.freeze([0.154, 0.328, 0.5, 0.672, 0.846].map((x, i) => Object.freeze({
  x, y: 0.116, color: STREAK_COLORS[i], delay: -i * 0.27,
})));

const BOKEH_COLORS = ['#ff3fd2', '#3ff0ff', '#ffc23f', '#b48cff'];
const BOKEH_SPOTS = [[40, 210, 26], [300, 170, 38], [210, 300, 18], [70, 360, 44], [330, 330, 22], [150, 230, 30], [260, 470, 34], [30, 500, 20], [350, 520, 28], [180, 160, 16]];
const DESIGN = Object.freeze({ width: 390, height: 844 });
export const BOKEH = Object.freeze(BOKEH_SPOTS.map(([x, y, size], i) => Object.freeze({
  x: x / DESIGN.width,
  y: y / DESIGN.height,
  size: (size / DESIGN.width) * 100, // in vmin, so the spots keep their size relative to the shorter side
  color: BOKEH_COLORS[i % BOKEH_COLORS.length],
  delay: -i * 0.31,
})));

/**
 * The zoom pulse 0–1 for the latest beat: 1 when it lands, easing to 0 over one PULSE_MS.
 * @param {number} now performance.now()
 * @param {number|null} beatAt when the beat is (or was) due, on the same clock
 */
export function beatPulse(now, beatAt) {
  if (!Number.isFinite(beatAt) || now < beatAt) return 0;
  const left = 1 - (now - beatAt) / PULSE_MS;
  return left > 0 ? left * left : 0;
}

/** How much the picture is zoomed for a pulse value. */
export const pulseZoom = (pulse) => 1 + PULSE_ZOOM * pulse;

/** Music counts as playing when the listener hears sound (not silence) that its music detector judges to be music. */
export function isMusicPlaying(status, isMusic) {
  return status === 'listening' && Boolean(isMusic);
}

/**
 * Moves the effect strength toward its target, so effects fade in when music starts and out when it stops.
 * @param {number} amount current strength 0–1
 * @param {number} target 0 or 1
 * @param {number} dtMs time since the last frame
 * @param {number} [fadeMs] time constant of the fade
 */
export function fadeToward(amount, target, dtMs, fadeMs = 450) {
  const step = Math.min(1, Math.max(0, dtMs) / fadeMs);
  const next = amount + (target - amount) * step;
  return Math.abs(next - target) < 0.002 ? target : next;
}

export const clampCrowdLine = (value) => {
  const [min, max] = CROWD_LINE_RANGE;
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : DEFAULT_CROWD_LINE;
};

// ── Saved between visits ──
export const STORAGE_KEYS = Object.freeze({
  effect: 'seesound.ar.effect', target: 'seesound.ar.target', crowdLine: 'seesound.ar.crowdLine',
  showScore: 'seesound.ar.showScore', // the staff and the chord cards: off by default, so the camera stays clear
});

function readKey(key, storage) {
  try { return storage?.getItem(key) ?? null; } catch { return null; }
}

function writeKey(key, value, storage) {
  try { storage?.setItem(key, String(value)); } catch { /* storage may be blocked (private mode) */ }
}

export function readFxSettings(storage = globalThis.localStorage) {
  const effect = readKey(STORAGE_KEYS.effect, storage);
  const target = readKey(STORAGE_KEYS.target, storage);
  const line = readKey(STORAGE_KEYS.crowdLine, storage);
  return {
    effect: isEffect(effect) ? effect : DEFAULT_EFFECT,
    target: isTarget(target) ? target : DEFAULT_TARGET,
    crowdLine: line === null ? DEFAULT_CROWD_LINE : clampCrowdLine(Number(line)),
    showScore: readKey(STORAGE_KEYS.showScore, storage) === 'true',
  };
}

export function saveFxSetting(name, value, storage = globalThis.localStorage) {
  if (!(name in STORAGE_KEYS)) throw new Error(`unknown AR effect setting "${name}"`);
  writeKey(STORAGE_KEYS[name], value, storage);
}
