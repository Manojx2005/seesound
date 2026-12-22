// The GLSL behind the screen effects. It draws only light, on a transparent canvas over the camera: the picture itself
// is never blurred, split or dimmed, so people and the room stay as sharp as the camera sees them. Ribbons of sound
// (one strand per chord note) flow through the view over a thin wash of the same colours; both lie
// behind the people in view. Each effect is a
// different shape of that light. WebGL 1 / GLSL ES 1.0 so it runs on old and cheap phones too.
import { MAX_PLAYERS } from './playerMask.js';

/** Strands of light: up to four chord notes, and the melody in the last slot. */
export const MAX_NOTES = 5;
/** Melody notes whose forms of light can be on screen at once (blooms.js). */
export const MAX_BLOOMS = 6;
export const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5); // (0,0) is the top left, like the video rows
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const COMMON = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform vec2 uVideoSize;
uniform vec2 uView;       // CSS px
uniform float uMirror;
uniform float uTime;
uniform float uPulse;
uniform float uWave;      // age of the last beat's ripple: 0 = just landed, 1 = gone
uniform vec4 uSound;      // leading note's RGB and the smoothed energy
uniform vec4 uNotes[${MAX_NOTES}]; // each strand's RGB and strength; the last one is the melody
uniform vec4 uBlooms[${MAX_BLOOMS}];      // each form's place in the view, age (0–1) and size
uniform vec4 uBloomColors[${MAX_BLOOMS}]; // each form's RGB and strength
uniform float uAmount;    // 0 = no light (silence), 1 = full
uniform float uPrism;
uniform float uGlitch;
uniform float uDream;
uniform float uKaleido;
uniform float uLine;      // light fades out below this height (the audience); above 1 it covers the whole view
uniform vec4 uRects[${MAX_PLAYERS}];
uniform float uRectCount;
uniform sampler2D uPeople; // the people's outline over the view, unmirrored
uniform float uHasPeople;
uniform sampler2D uPeopleBefore; // the outline before that one, and how far the view has moved on from it (0–1)
uniform float uPeopleTurn;

vec2 toVideo(vec2 s) {
  float va = uVideoSize.x / uVideoSize.y;
  float sa = uView.x / uView.y;
  vec2 k = sa > va ? vec2(1.0, va / sa) : vec2(sa / va, 1.0);
  vec2 v = (s - 0.5) * k + 0.5;
  if (uMirror > 0.5) v.x = 1.0 - v.x;
  return v;
}
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
// Screen position in units of the shorter side, so circles stay round in every orientation.
vec2 metric(vec2 s) { return s * uView / min(uView.x, uView.y); }
float oval(vec2 v, vec4 r) { return length((v - r.xy - r.zw * 0.5) / max(r.zw * 0.5, vec2(0.001))); }
`;

const CLEARING = `
float stageOnly(vec2 s) { return 1.0 - smoothstep(uLine - 0.12, uLine + 0.03, s.y); }
// How much shows here: nothing on people, so the strands and the colour lie behind them. Until the outline is known, a
// band's players get a rough oval instead.
float behindPeople(vec2 s) {
  if (uHasPeople > 0.5) {
    vec2 m = uMirror > 0.5 ? vec2(1.0 - s.x, s.y) : s;
    return 1.0 - smoothstep(0.3, 0.6, mix(texture2D(uPeopleBefore, m).r, texture2D(uPeople, m).r, uPeopleTurn));
  }
  vec2 v = toVideo(s);
  float open = 1.0;
  for (int i = 0; i < ${MAX_PLAYERS}; i++) {
    if (float(i) >= uRectCount) break;
    open = min(open, mix(0.12, 1.0, smoothstep(0.55, 1.1, oval(v, uRects[i]))));
  }
  return open;
}
`;

const COLOR_FIELD = `
// The room washed in the chord's colours: each note owns a slowly drifting part of the view. A thin tint, so every
// detail of the picture stays sharp underneath.
vec4 colorField(vec2 s) {
  vec3 sum = vec3(0.0);
  float total = 0.0001;
  for (int i = 0; i < ${MAX_NOTES}; i++) {
    vec4 note = uNotes[i];
    float k = float(i);
    float turn = k * 2.1 + 2.6 + uTime * 0.09;
    vec2 d = s - vec2(0.5 + 0.46 * cos(turn), 0.45 + 0.42 * sin(turn + 0.4 * sin(uTime * 0.13 + k)));
    float w = exp(-dot(d, d) * 9.0) * note.a * (i == ${MAX_NOTES - 1} ? 0.4 : 1.0); // the melody only adds a hint
    vec3 deep = note.rgb - 0.6 * min(note.r, min(note.g, note.b)); // same hue, richer: a pale note would only look grey
    sum += deep / max(0.001, max(deep.r, max(deep.g, deep.b))) * max(note.r, max(note.g, note.b)) * w;
    total += w;
  }
  float edge = smoothstep(0.1, 0.75, length((s - vec2(0.5, 0.48)) * vec2(1.0, 0.95)));
  float cover = (0.2 + 0.26 * edge) * (0.7 + 0.45 * uSound.a) * smoothstep(0.0, 0.02, total);
  return vec4(sum / total, 1.0) * cover;
}
`;

const RIBBONS = `
// The strands' light at p. rgb: colour, a: how much it covers the picture, so colours hold in a bright room.
vec4 ribbons(vec2 p, float centre) {
  float energy = uSound.a;
  float t = uTime;
  float x = p.x;
  if (uGlitch > 0.5) x = floor(p.x * 30.0) / 30.0; // steps, like an equaliser
  float sway = 0.6 * sin(x * 2.6 - t * 0.55) + 0.45 * sin(x * 1.3 + t * 0.31);
  centre += sway * (0.09 + 0.09 * energy);
  float fan = 0.3 + 0.7 * (0.5 + 0.5 * sin(x * 2.0 - t * 0.4));
  float width = 0.0026 + 0.0036 * energy + 0.004 * uDream;
  float spread = 0.02 + 0.004 * uDream;
  vec4 light = vec4(0.0);
  for (int i = 0; i < ${MAX_NOTES}; i++) {
    vec4 note = uNotes[i];
    if (note.a <= 0.01) continue;
    float k = float(i);
    float h = centre + (k - 2.0) * 0.1 * fan + 0.028 * sin(x * 5.0 + k * 1.9 + t * 1.1) * (0.4 + energy) - p.y;
    float gap = 1.0;
    if (uGlitch > 0.5) { // short bars that jump with the beat, with a gap between columns
      float jump = hash(floor(p.x * 30.0) + k * 7.0 + floor(t * 6.0));
      h += (jump - 0.5) * (0.03 + 0.09 * uPulse);
      gap = step(0.22, fract(p.x * 30.0));
      width = 0.005 + 0.012 * jump * energy;
    }
    float d = abs(h);
    float core = (1.0 - smoothstep(width * 0.5, width * 1.7, d)) * gap;
    float halo = spread / (d + spread);
    halo *= halo * halo * (0.5 + 0.6 * energy);
    float run = pow(0.5 + 0.5 * sin(x * 7.0 - t * 4.5 + k * 2.1), 10.0); // sparks of light riding the strand
    vec3 c = note.rgb * (core + halo) + core * run * 0.7;
    if (uPrism > 0.5) { // the strand's edges part into a fine spectrum, like light through glass
      vec3 q = (vec3(h) + vec3(-0.011, 0.0, 0.011) * (0.7 + energy)) / (width * 1.6);
      c += exp(-q * q) * 0.3 * (1.0 - core);
    }
    if (uDream > 0.5) { // a thin aurora rises from the strand
      float curtain = smoothstep(0.0, 0.03, h) * exp(-h * 5.0)
        * (0.5 + 0.5 * sin(p.x * 19.0 + 2.0 * sin(p.x * 6.0 + t * 0.8) + k * 1.7 + t * 0.6));
      c += note.rgb * curtain * (0.1 + 0.2 * energy);
      halo += curtain * (0.1 + 0.2 * energy);
    }
    light.rgb += c * note.a;
    light.a = 1.0 - (1.0 - light.a) * (1.0 - note.a * clamp(core + halo, 0.0, 1.0));
  }
  return light;
}

// Wraps the strands around the middle of the view as petals: x repeats and mirrors six times round, y is the radius.
vec2 petals(vec2 d) {
  float turn = 6.0 * atan(d.y, d.x) + uTime * 0.5;
  float r = length(d) * (0.95 - 0.06 * uPulse);
  return vec2(0.24 * cos(turn), r + 0.05 * cos(turn));
}
`;

const BLOOMS = `
// One form per melody note: it opens quickly, drifts up and fades. Round, or square with the equaliser's bars; petals
// with the turning pattern.
vec4 blooms(vec2 p) {
  vec4 light = vec4(0.0);
  for (int i = 0; i < ${MAX_BLOOMS}; i++) {
    vec4 tone = uBloomColors[i];
    if (tone.a <= 0.0) continue;
    vec4 form = uBlooms[i];
    float age = form.z;
    vec2 d = p - metric(form.xy) + vec2(0.0, 0.1 * age);
    float reach = form.w * (0.35 + 0.65 * (1.0 - exp(-age * 7.0))) * (1.0 + 0.25 * age);
    float far = mix(length(d), max(abs(d.x), abs(d.y)), uGlitch);
    far *= 1.0 + 0.16 * uKaleido * cos(6.0 * atan(d.y, d.x + 0.0001) + age * 2.0);
    float r = far / reach;
    if (r > 1.6) continue;
    float soft = 0.2 + 0.14 * uDream + 0.15 * age;
    float body = (1.0 - smoothstep(0.35, 1.1, r)) * (0.75 - 0.3 * age);
    float rim = exp(-pow((r - 0.85) / soft, 2.0)) * (0.35 + 0.35 * age); // the glow opens into a ring as it fades
    float core = exp(-r * r * 14.0) * (1.0 - age);
    float shown = tone.a * smoothstep(0.0, 0.05, age) * pow(1.0 - age, 1.4);
    vec3 c = tone.rgb * (body + rim) + vec3(core * 0.45);
    if (uPrism > 0.5) { // the rim parts into a fine spectrum, like the strands
      vec3 q = (vec3(r - 0.95) + vec3(-0.12, 0.0, 0.12)) / soft;
      c += exp(-q * q) * 0.16;
    }
    light.rgb += c * shown;
    light.a = 1.0 - (1.0 - light.a) * (1.0 - clamp((body + rim) * shown, 0.0, 1.0));
  }
  return light;
}
`;

const MAIN = `
void main() {
  vec2 p = metric(vUv);
  vec2 middle = metric(vec2(0.5, 0.42));
  vec4 light = uKaleido > 0.5
    ? ribbons(petals(p - middle), 0.42)
    : ribbons(p, uView.y / min(uView.x, uView.y) * 0.36);
  // Each beat sends a thin ring of light across the view.
  float ring = (length(p - middle) - uWave * 1.5) / 0.02;
  ring = exp(-ring * ring) * (1.0 - uWave) * (1.0 - uWave) * step(uWave, 0.999);
  light += vec4(uSound.rgb, 0.4) * ring * 0.35;
  light += blooms(p) * (1.0 - 0.6 * clamp(light.a, 0.0, 1.0)); // the notes lie behind the strands
  light = clamp(light, 0.0, 1.0);
  light += colorField(vUv) * (1.0 - light.a); // the colour lies behind the strands
  gl_FragColor = clamp(light, 0.0, 1.0) * behindPeople(vUv) * stageOnly(vUv) * uAmount; // premultiplied
}`;

export const FRAGMENT = COMMON + CLEARING + COLOR_FIELD + RIBBONS + BLOOMS + MAIN;
