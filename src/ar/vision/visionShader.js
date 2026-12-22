// The GLSL of the looks without ribbons: a flower, a door into the music's own place, and that place itself. They grow
// from the song alone (songGrowth.js) and never need to know what the camera sees. WebGL 1, one program per look.
import { HISTORY, ROWS } from './songGrowth.js';

const COMMON = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform vec2 uView;        // CSS px
uniform vec2 uSpot;        // where it was opened, 0-1
uniform float uPixel;      // one drawn pixel, in units of the shorter side: edges stay about that soft at any size
uniform float uTime;
uniform float uBeat;       // beats since the song began; it flows on evenly
uniform float uPulse;
uniform float uFlash;      // 0 when the beat flash is off
uniform float uAmount;     // 0 = gone, 1 = full
uniform sampler2D uHistory; // one column a beat (songGrowth.js)
const vec3 INK = vec3(0.035, 0.022, 0.075);
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec4 heard(float beat, float row) { return texture2D(uHistory, vec2((mod(beat, ${HISTORY}.0) + 0.5) / ${HISTORY}.0, (row + 0.5) / ${ROWS}.0)); }
vec3 chordTone(float beat) { vec3 c = heard(beat, 0.0).rgb; return c * c; }
// Screen position in units of the shorter side, so everything keeps its shape in every orientation.
vec2 metric(vec2 s) { return s * uView / min(uView.x, uView.y); }
vec3 finish(vec3 c) { c = c * (1.0 + c * 0.18) / (1.0 + c * 0.42); return pow(clamp(c, 0.0, 1.0), vec3(0.4545)) + (hash(vUv * 917.0 + fract(uTime)) - 0.5) * 0.018; }

`;

const BLOOM = `uniform vec4 uShape;       // petals in a ring, how pointed they are, a seed, and 1 for a finished flower
uniform vec3 uHeart;       // a finished flower's two colours
uniform vec3 uEdge;
// A flower of satin: each beat opens a new ring of petals in the middle, and the older rings are pushed outwards.
vec4 flower(vec2 d) {
  float r = length(d); if (r > 0.62) return vec4(0.0);
  float still = uShape.w, a = atan(d.y, d.x), part = mix(fract(uBeat), 0.55, still), beat = mix(floor(uBeat), uShape.z * 13.0 + 40.0, still);
  float grown = pow(mix(clamp(uBeat / 13.0, 0.0, 1.0), 1.0, still), 0.72);
  float shadow = 0.5 * exp(-pow(max(length(d - vec2(0.025, 0.055)) - 0.25 * grown, 0.0) / (0.03 + 0.07 * grown), 2.0));
  vec4 o = vec4(vec3(0.03, 0.01, 0.07) * shadow, shadow); float near = 9.0; vec3 col = vec3(0.0); float cover = 0.0;
  for (int i = 0; i < 14; i++) {
    if (cover > 0.995) break;
    float k = float(i), age = k + part, born = beat - k; if (born < 0.0) break; // the song had not begun
    float isThere = step(0.0, born); // said again as a number: some phones draw on after a way out
    float out1 = clamp(age / 13.0, 0.0, 1.0);
    float R = 0.045 + 0.39 * pow(out1, 0.72); if (r > R * 1.12 + 0.12) continue;
    isThere *= step(r, R * 1.12 + 0.12);
    float fade = isThere * mix(1.0 - smoothstep(13.2, 14.0, age), 1.0, still), open = smoothstep(0.0, 1.0, age);
    float m = uShape.x + floor(out1 * 3.0), point = uShape.y, turn = a + born * 2.39996 + mix(0.10, 0.05, still) * uTime + 0.5 * r / R;
    float cell = turn / 6.28318 * m, id = mod(floor(cell), m), u = fract(cell) * 2.0 - 1.0, wob = hash(vec2(id, born)) - 0.5;
    float round_ = pow(max(1.0 - pow(abs(u), 2.4), 0.0), 0.5), sharp = pow(max(1.0 - abs(u), 0.0), 0.8);
    float ruffle = (0.020 * sin(u * 6.0 + wob * 9.0 + uTime * 0.8) + 0.008 * sin(u * 13.0 - uTime * 0.6 + id)) * (1.0 - point);
    float edge = R * open * (0.60 + 0.40 * mix(round_, sharp, point) + ruffle + 0.07 * wob), g = edge - r;
    if (g > 0.0) {
      float v = clamp(r / edge, 0.0, 1.0), curl = v - 0.62 + 0.5 * smoothstep(0.82, 1.0, v);
      float across = u * 0.95 + 0.22 * cos(u * 5.0 + v * 3.0 + wob * 6.0); vec2 er = d / max(r, 0.001), et = vec2(-er.y, er.x);
      vec3 n = normalize(vec3(et * across - er * curl * 0.95, 0.85)), L = normalize(vec3(-0.45, -0.75, 0.6));
      vec3 sung = heard(born, 1.0).rgb;
      vec3 base = still > 0.5 ? mix(uHeart * uHeart, uEdge * uEdge, smoothstep(0.1, 0.95, out1)) : mix(chordTone(born), sung * sung, 0.12);
      float lit = max(dot(n, L), 0.0), back = pow(max(dot(n, normalize(vec3(0.7, 0.5, 0.3))), 0.0), 3.0), sp = pow(max(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 34.0);
      float vein = 0.5 + 0.5 * sin(u * 40.0 * (1.15 - 0.55 * v) + wob * 5.0);
      vec3 c = mix(base * base * 0.35, base, smoothstep(0.35, 1.0, v)) * (0.10 + 1.05 * lit) * (0.94 + 0.06 * vein);
      c += base * back * 0.35 + mix(base, vec3(1.0, 0.93, 0.88), 0.55) * (sp * 0.26 + 0.5 * exp(-pow(g / (0.010 * R + 0.0012), 2.0)) * (0.25 + lit));
      c *= 1.0 - 0.85 * exp(-near / (0.022 + 0.03 * R)); // the ring above throws its shadow
      float w = smoothstep(0.0, max(0.0022, 1.6 * uPixel), g) * fade * (1.0 - cover); col += c * w; cover += w;
    }
    near = min(near, mix(9.0, max(-g, 0.0), isThere));
  }
  float heart = exp(-pow(r / 0.012, 2.0)); col += vec3(1.0, 0.86, 0.6) * heart * (0.6 + 0.6 * uPulse * (1.0 - still));
  return vec4(finish(col / max(cover, 0.001)) * cover, cover) + o * (1.0 - cover);
}

void main() { gl_FragColor = clamp(flower(metric(vUv) - metric(uSpot)), 0.0, 1.0) * uAmount; }`;

const PLACE = `
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
// The land: every two beats lay down one fold of silk at our feet, which then moves away towards the horizon.
const float FOLD = 0.92;
float land(vec2 q) {
  float s = q.y / FOLD - uBeat * 0.5 + 1.0;
  float bend = 0.55 * sin(q.x * 0.55 + q.y * 0.25) + 0.25 * sin(q.x * 1.3 - q.y * 0.4 + 2.0);
  float w = fract(s + bend * 0.55), crest = pow(w, 1.7) * (1.0 - smoothstep(0.86, 1.0, w));
  float big = 0.5 + 0.5 * sin(q.x * 0.38 + s * 0.8);
  return crest * (0.42 + 0.62 * big) + 0.16 * sin(q.x * 0.8 + s * 1.1) + 0.12 * smoothstep(1.2, 4.0, abs(q.x)) * abs(q.x);
}
vec3 landColor(vec2 q) {
  float s = q.y / FOLD - uBeat * 0.5 + 1.0 + 0.55 * (0.55 * sin(q.x * 0.55 + q.y * 0.25) + 0.25 * sin(q.x * 1.3 - q.y * 0.4 + 2.0));
  float i = floor(s), f = fract(s);
  vec3 a = heard(-2.0 * i, 2.0).rgb, b = heard(-2.0 * i - 2.0, 2.0).rgb;
  return mix(a * a, b * b, smoothstep(0.86, 1.0, f));
}
vec3 skyTone() { float b = uBeat - 1.0, i = floor(b); return mix(chordTone(i), chordTone(i + 1.0), smoothstep(0.2, 1.0, b - i)); }
vec4 voice(float b) { float i = floor(b); vec4 v = mix(heard(i, 1.0), heard(i + 1.0, 1.0), smoothstep(0.25, 1.0, b - i)); return vec4(v.rgb * v.rgb, v.a); }
vec3 sky(vec3 rd, vec3 tone) {
  float y = max(rd.y, 0.0);
  vec3 c = mix(mix(tone, vec3(1.0, 0.6, 0.45), 0.3) * 0.62, INK, smoothstep(0.0, 0.36, y));
  float d = length(rd.xy - vec2(0.0, 0.115)), r = 0.17 + 0.006 * uPulse;
  vec3 disc = mix(vec3(1.0, 0.93, 0.8), mix(tone, vec3(1.0, 0.6, 0.45), 0.35), smoothstep(0.24, -0.02, rd.y));
  c += tone * 0.5 * exp(-max(d - r, 0.0) * 7.0);
  c = mix(c, disc, 1.0 - smoothstep(r - uPixel, r + uPixel, d));
  vec2 g = rd.xy * 85.0; float st = hash(floor(g));
  c += step(0.985, st) * smoothstep(0.35, 0.0, length(fract(g) - 0.5)) * smoothstep(0.2, 0.5, y) * (0.5 + 0.5 * sin(uTime * 2.0 + st * 900.0));
  return c;
}
// The voice hangs over the land as a curtain of light: its lower hem follows the tune.
vec3 curtain(vec2 p, float side) {
  vec3 sum = vec3(0.0);
  for (int l = 0; l < 2; l++) {
    float k = float(l), b = uBeat - 1.0 - (side + 0.1 - p.x) * (4.2 + k * 1.6) - k * 1.5;
    vec4 v = voice(b); float hem = 0.21 + 0.17 * v.a + 0.05 * k + 0.012 * sin(p.x * 14.0 + uTime + k), h = p.y - hem;
    float rays = 0.45 + 0.55 * noise(vec2(p.x * 34.0 + 2.5 * sin(p.x * 5.0 + uTime * 0.4), uTime * 0.5 + k * 7.0));
    float veil = smoothstep(-0.006, 0.012, h) * exp(-max(h, 0.0) * (6.5 + 3.0 * k)) * rays;
    float line = exp(-pow(h / 0.0045, 2.0)) * (1.0 - 0.6 * k);
    sum += (v.rgb * veil * (0.75 - 0.35 * k) + mix(v.rgb, vec3(1.0), 0.55) * line) * smoothstep(-side - 0.32, -side + 0.13, p.x);
  }
  return sum;
}
// One point of the land, lit and with the haze of its distance.
vec3 ground(vec3 ro, vec3 rd, float d, vec3 tone) {
  vec3 q = ro + rd * d; float e = 0.004 + max(0.003, 1.5 * uPixel) * d; // no finer than a pixel, or the crests glitter
  vec3 n = normalize(vec3(land(q.xz - vec2(e, 0.0)) - land(q.xz + vec2(e, 0.0)), 2.0 * e, land(q.xz - vec2(0.0, e)) - land(q.xz + vec2(0.0, e))));
  vec3 sun = normalize(vec3(-0.12, 0.34, 1.0)), base = landColor(q.xz);
  float dif = max(dot(n, sun), 0.0), lamp = max(dot(n, normalize(vec3(0.75, 0.5, -0.5))), 0.0);
  float threads = 0.5 + 0.5 * sin(q.x * 46.0 + 9.0 * sin(q.z * 0.7) + 3.0 * n.x);
  float spec = pow(max(dot(n, normalize(sun - rd)), 0.0), 26.0), rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.5);
  vec3 c = base * (0.03 + 0.5 * lamp + 0.62 * dif * dif) * (0.9 + 0.1 * threads * exp(-d * 0.25));
  c += mix(base, vec3(1.0, 0.9, 0.78), 0.55) * spec * 0.75 + mix(base, tone, 0.5) * rim * 0.55;
  float since = mod(uBeat + 1.0, 2.0), ring = length(q.xz - vec2(0.0, 1.0)) - since * 5.5; // the drum runs out over the land
  c += mix(base, vec3(1.0), 0.6) * exp(-ring * ring * 26.0) * pow(1.0 - since * 0.5, 2.0) * 0.8 * uFlash;
  return mix(mix(tone, vec3(1.0, 0.6, 0.45), 0.3) * 0.62, c, exp(-pow(d * 0.068, 2.4)));
}
vec3 world(vec2 p, float side) {
  vec3 tone = skyTone(), ro = vec3(0.35 * sin(uTime * 0.11), 1.55, 0.0), rd = normalize(vec3(p.x, p.y - 0.06, 1.0));
  vec3 col = sky(rd, tone); float d = 0.0, hit = 0.0, graze = 0.0, crest = 0.0;
  // The hills never reach above this line, so a ray starts where it could first meet one, and most of the sky needs none.
  float fall = 0.12 * abs(rd.x) - rd.y;
  if (fall > 0.02) {
    d = 0.53 / fall;
    float before = d;
    // Some phones keep moving the pixels that have left a loop, in blocks of 8 by 8, and the land fell to pieces. So a ray
    // that has arrived takes steps of nothing, and only leaves after one of those: running on changes nothing.
    for (int i = 0; i < 61; i++) {
      if (hit > 0.5 || d > 24.0) break;
      vec3 q = ro + rd * d; float h = q.y - land(q.xz);
      float isOut = (1.0 - hit) * step(d, 24.0), met = isOut * (1.0 - step(min(0.0015, 0.15 * uPixel) * d, h)), go = isOut - met;
      float part = 1.0 - h / (d * uPixel), isCloser = go * step(graze, part); // passing within a pixel of a crest: it covers part of this pixel
      graze = mix(graze, part, isCloser); crest = mix(crest, d, isCloser);
      before = mix(before, d, go); d += go * (h * 0.48 + 0.0015 * d); hit += met;
    }
    if (hit > 0.5) {
      for (int i = 0; i < 4; i++) { float m = 0.5 * (before + d); vec3 q = ro + rd * m; if (q.y < land(q.xz)) d = m; else before = m; } // the exact edge
      col = ground(ro, rd, d, tone);
    }
  }
  if (hit < 0.5) col += curtain(p, side);
  if (graze > 0.0 && (hit < 0.5 || d > crest * 1.04)) col = mix(col, ground(ro, rd, crest, tone), graze);
  return col;
}
`;

const DOOR = `
// The rim carries the last twelve beats of the tune once around.
vec3 rim(float a) {
  float turn = (a / 6.28318 + 0.5) * 12.0, i = floor(turn); vec3 x = heard(floor(uBeat) - i, 1.0).rgb, y = heard(floor(uBeat) - mod(i + 1.0, 12.0), 1.0).rgb;
  return mix(x * x, y * y, smoothstep(0.0, 1.0, turn - i));
}
// A doorway in the room, opened where the screen was tapped.
vec4 door(vec2 p, vec2 at) {
  vec2 d = p - at; float r = length(d); if (r > 0.85) return vec4(0.0);
  float a = atan(d.y, d.x);
  float wave = 0.010 * sin(a * 3.0 + uTime * 1.3) + 0.007 * sin(a * 7.0 - uTime * 2.1) + 0.004 * sin(a * 13.0 + uTime * 3.0);
  float R = 0.355 + 0.018 * uPulse + wave, g = r - R, thick = 0.021;
  vec3 tone = skyTone(), glow = mix(tone, voice(uBeat).rgb, 0.4);
  float spill = exp(-max(g, 0.0) * 9.0) * 0.5; // its light falls on the wall around it
  float shade = exp(-max(g, 0.0) * 26.0) * 0.45;
  vec4 o = vec4(pow(glow, vec3(0.4545)) * spill, spill); o = o * (1.0 - shade) + vec4(0.02, 0.01, 0.05, 1.0) * shade * 0.6;
  if (g < 0.0) {
    vec2 q = d * 1.18; vec3 w = world(vec2(q.x + (uSpot.x - 0.5) * 0.12, -q.y - 0.02), 0.43);
    w *= 0.55 + 0.45 * smoothstep(0.0, 0.05, -g); return vec4(finish(w), 1.0) * smoothstep(0.0, 0.003, -g) + o * (1.0 - smoothstep(0.0, 0.003, -g));
  }
  if (g < thick) { // a rim like poured metal, taking the colours of the notes
    float u = g / thick * 2.0 - 1.0; vec3 n = normalize(vec3(cos(a) * u, -sin(a) * u, sqrt(max(0.0, 1.0 - u * u)) + 0.05));
    float env = 0.5 + 0.5 * sin(n.y * 5.0 + n.x * 3.0 + a * 2.0 + uTime * 0.5); vec3 m = rim(a);
    vec3 c = mix(INK, m, 0.25 + 0.75 * env) + vec3(1.0, 0.95, 0.9) * pow(max(dot(n, normalize(vec3(-0.5, 0.7, 0.6))), 0.0), 14.0) * 1.3;
    float k = smoothstep(1.0, 1.0 - max(0.14, 3.0 * uPixel / thick), abs(u)); return vec4(finish(c), 1.0) * k + o * (1.0 - k);
  }
  return o;
}


void main() { gl_FragColor = clamp(door(metric(vUv), metric(uSpot)), 0.0, 1.0) * uAmount; }`;

const WORLD = `
void main() {
  vec2 p = metric(vUv), size = metric(vec2(1.0));
  gl_FragColor = vec4(finish(world(vec2(p.x - size.x * 0.5, size.y * 0.47 - p.y) * 0.86, size.x * 0.43)), 1.0) * uAmount;
}`;

export const FRAGMENTS = Object.freeze({ bloom: COMMON + BLOOM, door: COMMON + PLACE + DOOR, world: COMMON + PLACE + WORLD });
