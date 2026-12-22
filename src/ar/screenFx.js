// Screen effects for the AR camera view (design: "Effects on the screen" on the SeeSound AR canvas).
// Pure: the effect table, what the shader is told each frame, overlay positions, and the saved settings.

import { SEESOUND } from '../harmony/colors.js';
import { chordVoicing, gelColor } from '../visual/stageLight.js';
import { MAX_NOTES } from './fxShader.js';

/** Looks that grow from the song alone (vision/): a flower, a door into the music's own place, and that place. They need no detection. */
export const VISIONS = Object.freeze(['bloom', 'door', 'world']);
/** The four styles of the ribbons, chosen in the settings. */
export const RIBBONS = Object.freeze(['prism', 'glitch', 'dream', 'kaleido']);
export const EFFECTS = Object.freeze(['off', ...VISIONS, ...RIBBONS]);
export const DEFAULT_EFFECT = 'bloom';
export const DEFAULT_RIBBON = 'prism';
export const isVision = (effect) => VISIONS.includes(effect);
export const isRibbon = (effect) => RIBBONS.includes(effect);

/**
 * Where the music comes from, and so where the effects go:
 *   band:    players on a stage (stage light aimed at them, nothing over the audience)
 *   speaker: anywhere: music in the room, the street, a café (ribbons over the whole view, no stage light)
 *   device:  this phone or computer itself, e.g. Spotify or YouTube Music playing on it (effects over the whole view,
 *            no stage light: there is no stage to light)
 */
export const TARGETS = Object.freeze(['speaker', 'band', 'device']);
export const DEFAULT_TARGET = 'speaker'; // everyday places first: a room, a street, a café

/** Sources whose music comes out of this device itself: they count as the 'device' target whatever is chosen. */
const DEVICE_SOURCES = new Set(['song', 'computer']);

/** The target in effect: a song or this computer's sound is always music from the device. */
export const effectiveTarget = (target, source) => (DEVICE_SOURCES.has(source) ? 'device' : target);

/** The stage light (beams, haze, floor) belongs to a band on a stage; everyday places get none. */
export const hasStageLight = (target) => target === 'band';

/** One beat of the design's demo (89 bpm). Used for the zoom pulse when a beat arrives. */
export const PULSE_MS = 675;
const PULSE_ZOOM = 0.05; // the picture breathes from 105 % back to 100 % on each beat

/** Bottom 30 % of the frame is the crowd by default (heads in front of the camera). */
export const DEFAULT_CROWD_LINE = 0.7;
export const CROWD_LINE_RANGE = Object.freeze([0.3, 0.95]);

// Each effect is a shape of light over the untouched camera picture. prism: strands with spectrum edges; glitch: stepped
// equaliser bars; dream: soft strands with an aurora; kaleido: the strands folded into a turning six-fold pattern.
const shape = (name) => Object.freeze({ prism: 0, glitch: 0, dream: 0, kaleido: 0, ...(name ? { [name]: 1 } : {}) });
const SHADER = Object.freeze({
  off: shape(null), prism: shape('prism'), glitch: shape('glitch'), dream: shape('dream'), kaleido: shape('kaleido'),
});

// Light leaks (Prism and Dream only): two soft coloured glows drifting at the corners.
const LEAKS = Object.freeze({
  prism: ['rgba(255,63,210,.75)', 'rgba(63,240,255,.6)'],
  dream: ['rgba(255,180,230,.8)', 'rgba(160,140,255,.7)'],
});

/** Shader settings for a style of ribbon; unknown names get the default one. */
export function shaderSettings(effect) {
  return SHADER[effect] ?? SHADER[DEFAULT_RIBBON];
}

/** The two light-leak colours for an effect, or null when it has none. */
export function leakColors(effect) {
  return LEAKS[effect] ?? null;
}

export const isEffect = (value) => EFFECTS.includes(value);
export const isTarget = (value) => TARGETS.includes(value);

// Positions as fractions of the view, taken from the design's phone frame (390 × 844). The landscape and tablet
// frames use the same fractions, so one table fits every screen and orientation.
const BOKEH_COLORS = [11, 6, 2, 9, 5, 0, 7, 3, 10, 8].map((pc) => SEESOUND[pc]);
const BOKEH_SPOTS = [[40, 210, 26], [300, 170, 38], [210, 300, 18], [70, 360, 44], [330, 330, 22], [150, 230, 30], [260, 470, 34], [30, 500, 20], [350, 520, 28], [180, 160, 16]];
const DESIGN = Object.freeze({ width: 390, height: 844 });
export const BOKEH = Object.freeze(BOKEH_SPOTS.map(([x, y, size], i) => Object.freeze({
  x: x / DESIGN.width,
  y: y / DESIGN.height,
  size: (size / DESIGN.width) * 100, // in vmin, so the spots keep their size relative to the shorter side
  delay: -i * 0.31,
})));

// Follow the stage palette: pitch class sets hue, register sets lightness (docs/chromesthesia-research.md).
// Use the key's tonic triad between chords. Dream softens the same colours by one register.
export function overlayColors(effect, chord, musicalKey, melody) {
  const defaults = leakColors(effect);
  if (!defaults) return null;
  const harmony = chord ?? (musicalKey && { root: musicalKey.tonic, quality: musicalKey.mode });
  const lift = effect === 'dream' ? 1 : 0;
  const notes = chordVoicing(harmony);
  const tones = notes.map(({ pc, octave }) => gelColor(pc, octave - 1 + lift));
  const lead = melody && gelColor(melody.pc, melody.octave + lift);
  const accents = notes.map(({ pc }) => gelColor(pc, 2 + lift, SEESOUND));
  const spots = tones.length ? [...tones, ...accents] : BOKEH_COLORS;
  const highlights = lead ? [lead, gelColor(melody.pc, melody.octave - 1 + lift, SEESOUND)] : [];
  return {
    left: tones[0] ?? defaults[0],
    right: lead ?? tones[1] ?? defaults[1],
    spots: [...highlights, ...spots],
  };
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/**
 * The ribbons of sound: one strand per chord note in exactly that note's palette colour, and one for the melody. Between chords the
 * key's home triad stays. notes: RGB and strength per strand, flat, as the shader takes them; tint: the leading colour.
 */
export function strandColors(chord, musicalKey, melody) {
  const melodySlot = MAX_NOTES - 1;
  const harmony = chord ?? (musicalKey && { root: musicalKey.tonic, quality: musicalKey.mode });
  const strands = chordVoicing(harmony).slice(0, melodySlot)
    .map(({ pc }) => [...rgb(SEESOUND[pc]), 1]);
  const lead = melody ? rgb(SEESOUND[melody.pc]) : null;
  const slots = Array.from({ length: MAX_NOTES }, (_, i) => {
    if (i === melodySlot) return lead ? [...lead, 1] : [0, 0, 0, 0];
    return strands[i] ?? [0, 0, 0, 0];
  });
  const [r = 0, g = 0, b = 0] = lead ?? strands[0] ?? [];
  return { notes: slots.flat(), tint: [r, g, b] };
}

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

/** The beat's ripple: 0 when the beat lands, 1 when it has crossed the picture and gone. */
export const WAVE_MS = 850;
export function beatWave(now, beatAt) {
  if (!Number.isFinite(beatAt) || now < beatAt) return 1;
  return Math.min(1, (now - beatAt) / WAVE_MS);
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
