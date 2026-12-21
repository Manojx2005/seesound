// Draws the camera picture through the screen effects in one WebGL pass: RGB split, bloom, dream echo,
// kaleidoscope, glitch slices, grain and vignette, only inside the mask (the band, the stage, or the whole view).
// WebGL 1 / GLSL ES 1.0 so it runs on old and cheap phones too.
import { MAX_PLAYERS } from './playerMask.js';

/** What the effects may cover. */
export const MASK = Object.freeze({ stage: 0, players: 1, all: 2 });
/** Long side of the drawing buffer, in device pixels: the camera is 720p, so more buys nothing and costs battery. */
export const MAX_SIDE = 960;

const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5); // (0,0) is the top left, like the video rows
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uVideo;
uniform vec2 uVideoSize;
uniform vec2 uView;       // CSS px, for effects measured in px
uniform float uMirror;
uniform float uTime;
uniform float uPulse;
uniform float uAmount;    // 0 = no effects (silence), 1 = full
uniform float uSplit;
uniform float uBloom;
uniform float uGlitch;
uniform float uDream;
uniform float uKaleido;
uniform float uGrain;
uniform float uBase;
uniform float uMaskMode;
uniform float uLine;
uniform vec4 uRects[${MAX_PLAYERS}];
uniform float uRectCount;

vec2 toVideo(vec2 s) {
  float va = uVideoSize.x / uVideoSize.y;
  float sa = uView.x / uView.y;
  vec2 k = sa > va ? vec2(1.0, va / sa) : vec2(sa / va, 1.0);
  vec2 v = (s - 0.5) * k + 0.5;
  if (uMirror > 0.5) v.x = 1.0 - v.x;
  return v;
}
vec3 cam(vec2 s) { return texture2D(uVideo, clamp(toVideo(s), 0.0, 1.0)).rgb; }
vec3 screenBlend(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - b); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 hueRotate(vec3 c, float a) {
  const mat3 toYiq = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
  const mat3 toRgb = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
  vec3 yiq = toYiq * c;
  float h = atan(yiq.z, yiq.y) + a;
  float chroma = length(yiq.yz);
  return toRgb * vec3(yiq.x, chroma * cos(h), chroma * sin(h));
}

// The design's red/cyan drift: a step every 0.27 s through -7, 4, -3, 6, 0 px.
float splitStep(float t) {
  float k = floor(mod(t / 0.27, 5.0));
  if (k < 0.5) return 0.0;
  if (k < 1.5) return -7.0;
  if (k < 2.5) return 4.0;
  if (k < 3.5) return -3.0;
  return 6.0;
}

// A torn band: [y0, y0 + h] tears sideways twice in each 2.2 s cycle (fractions of the view width).
float tear(float y, float y0, float h, float seed) {
  if (y < y0 || y > y0 + h) return 0.0;
  float p = fract(uTime / 2.2 + seed);
  if (p < 0.10) return 0.0;
  if (p < 0.12) return -0.072;
  if (p < 0.14) return 0.046;
  if (p < 0.55) return 0.0;
  if (p < 0.57) return 0.087;
  if (p < 0.60) return -0.031;
  return 0.0;
}

float boxMask(vec2 v, vec4 r) {
  vec2 d = max(r.xy - v, v - (r.xy + r.zw));
  return 1.0 - smoothstep(0.0, 0.04, max(d.x, d.y));
}

float effectMask(vec2 s) {
  if (uMaskMode > 1.5) return 1.0;
  if (uMaskMode > 0.5) {
    vec2 v = toVideo(s);
    float m = 0.0;
    for (int i = 0; i < ${MAX_PLAYERS}; i++) {
      if (float(i) < uRectCount) m = max(m, boxMask(v, uRects[i]));
    }
    return m;
  }
  return 1.0 - smoothstep(uLine - 0.12, uLine + 0.03, s.y); // a soft fade, so the stage's edge never reads as a band
}

vec3 effects(vec2 s0) {
  vec2 s = (s0 - 0.5) / (1.0 + 0.05 * uPulse) + 0.5;
  if (uKaleido > 0.5 && s.x > 0.5) s.x = 1.0 - s.x;
  if (uGlitch > 0.5) {
    s.x += tear(s.y, 0.178, 0.031, 0.0) + tear(s.y, 0.310, 0.017, 0.37) + tear(s.y, 0.495, 0.047, 0.74)
      + tear(s.y, 0.664, 0.021, 0.11) + tear(s.y, 0.818, 0.036, 0.48);
  }
  vec3 col = cam(s);
  if (uSplit > 0.0) {
    float off = (uSplit + splitStep(uTime)) / uView.x;
    col = screenBlend(col, vec3(cam(s - vec2(off, 0.0)).r, 0.0, 0.0) * 0.75);
    col = screenBlend(col, vec3(0.0, cam(s + vec2(off, 0.0)).gb) * 0.75);
  }
  if (uDream > 0.5) {
    float z = 1.07 + 0.03 * sin(uTime * 2.327);
    col = screenBlend(col * uBase, cam((s - 0.5) / z + 0.5) * 0.35);
  }
  if (uBloom > 0.0) {
    vec2 r = vec2(9.0) / uView;
    vec3 glow = cam(s + vec2(r.x, 0.0)) + cam(s - vec2(r.x, 0.0)) + cam(s + vec2(0.0, r.y)) + cam(s - vec2(0.0, r.y))
      + cam(s + r * 0.7) + cam(s - r * 0.7) + cam(s + vec2(r.x, -r.y) * 0.7) + cam(s + vec2(-r.x, r.y) * 0.7);
    col = screenBlend(col, glow / 8.0 * uBloom);
  }
  if (uKaleido > 0.5) {
    if (s0.y > 0.5) col = screenBlend(col, cam(vec2(s.x, 1.0 - s.y)) * 0.55);
    col = hueRotate(col, uTime * 0.6283);
  }
  if (uGlitch > 0.5) {
    if (mod(gl_FragCoord.y, 3.0) < 1.0) col *= 0.65;
    float bar = fract(uTime * 0.37) * 0.9 + 0.05;
    if (abs(s0.y - bar) < 1.5 / uView.y) col = screenBlend(col, vec3(0.25, 0.94, 1.0));
  }
  if (uGrain > 0.0) {
    float n = hash(gl_FragCoord.xy + floor(uTime * 10.0));
    vec3 overlay = mix(2.0 * col * n, 1.0 - 2.0 * (1.0 - col) * (1.0 - n), step(0.5, col));
    col = mix(col, overlay, uGrain);
  }
  float edge = smoothstep(0.5, 1.0, length((s0 - 0.5) * 1.42));
  return clamp(col * (1.0 - 0.75 * edge), 0.0, 1.0);
}

void main() {
  vec3 base = cam(vUv);
  float m = effectMask(vUv) * uAmount;
  gl_FragColor = vec4(m > 0.001 ? mix(base, effects(vUv), m) : base, 1.0);
}`;

const UNIFORMS = ['uVideo', 'uVideoSize', 'uView', 'uMirror', 'uTime', 'uPulse', 'uAmount', 'uSplit', 'uBloom', 'uGlitch',
  'uDream', 'uKaleido', 'uGrain', 'uBase', 'uMaskMode', 'uLine', 'uRects', 'uRectCount'];

const HAVE_CURRENT_DATA = 2;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`screen effect shader did not compile: ${log}`);
  }
  return shader;
}

function link(gl) {
  const program = gl.createProgram();
  const shaders = [compile(gl, gl.VERTEX_SHADER, VERTEX), compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)];
  shaders.forEach((s) => gl.attachShader(program, s));
  gl.linkProgram(program);
  shaders.forEach((s) => gl.deleteShader(s));
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`screen effect shader did not link: ${log}`);
  }
  return program;
}

/** The drawing-buffer size for a canvas shown at css px on a screen with this pixel ratio. */
export function bufferSize(cssWidth, cssHeight, dpr = 1) {
  const longest = Math.max(cssWidth, cssHeight, 1);
  const scale = Math.min(dpr, MAX_SIDE / longest);
  return [Math.max(1, Math.round(cssWidth * scale)), Math.max(1, Math.round(cssHeight * scale))];
}

/** Players' boxes as the flat array uniform4fv takes, padded to MAX_PLAYERS. */
export function rectArray(boxes) {
  const flat = new Float32Array(MAX_PLAYERS * 4);
  boxes.slice(0, MAX_PLAYERS).forEach((box, i) => flat.set(box, i * 4));
  return flat;
}

/**
 * A renderer for one canvas, or null when the browser has no WebGL (the plain camera then shows instead).
 * @param {HTMLCanvasElement} canvas
 * @param {{ onError?: (error: Error) => void }} [options]
 */
export function createFxRenderer(canvas, { onError = null } = {}) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;
  let program;
  try {
    program = link(gl);
  } catch (error) {
    onError?.(error);
    return null;
  }
  let isLost = false;
  const onLost = (event) => { event.preventDefault(); isLost = true; };
  canvas.addEventListener('webglcontextlost', onLost);

  const where = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one triangle covers the view
  const aPos = gl.getAttribLocation(program, 'aPos');
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  /**
   * Draw one frame. Returns false when nothing could be drawn (no video frame yet, or the GPU dropped the context).
   * @param {HTMLVideoElement} video
   * @param {object} u settings: see the uniforms above (time in s, view in CSS px, boxes as 0–1 [x, y, w, h])
   */
  function draw(video, u) {
    if (isLost || !video || video.readyState < HAVE_CURRENT_DATA || !(video.videoWidth > 0)) return false;
    const [width, height] = bufferSize(u.view[0], u.view[1], u.dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
    } catch (error) {
      onError?.(error);
      return false;
    }
    gl.uniform1i(where.uVideo, 0);
    gl.uniform2f(where.uVideoSize, video.videoWidth, video.videoHeight);
    gl.uniform2f(where.uView, u.view[0], u.view[1]);
    gl.uniform1f(where.uMirror, u.mirror ? 1 : 0);
    gl.uniform1f(where.uTime, u.time);
    gl.uniform1f(where.uPulse, u.pulse);
    gl.uniform1f(where.uAmount, u.amount);
    gl.uniform1f(where.uSplit, u.fx.split);
    gl.uniform1f(where.uBloom, u.fx.bloom);
    gl.uniform1f(where.uGlitch, u.fx.glitch);
    gl.uniform1f(where.uDream, u.fx.dream);
    gl.uniform1f(where.uKaleido, u.fx.kaleido);
    gl.uniform1f(where.uGrain, u.fx.grain);
    gl.uniform1f(where.uBase, u.fx.base);
    gl.uniform1f(where.uMaskMode, u.mask);
    gl.uniform1f(where.uLine, u.line);
    gl.uniform4fv(where.uRects, rectArray(u.boxes));
    gl.uniform1f(where.uRectCount, Math.min(u.boxes.length, MAX_PLAYERS));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  function dispose() {
    canvas.removeEventListener('webglcontextlost', onLost);
    if (isLost) return;
    gl.deleteTexture(texture);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
  }

  return { draw, dispose, get isLost() { return isLost; } };
}
