// Draws the ribbons of sound in one WebGL pass (the GLSL is in fxShader.js) on a transparent canvas over the camera.
import { FRAGMENT, MAX_BLOOMS, MAX_NOTES, VERTEX } from './fxShader.js';
import { MASK_SIDE } from './personMask.js';
import { MAX_PLAYERS } from './playerMask.js';

/** What the effects may cover. */
export const MASK = Object.freeze({ stage: 0, players: 1, all: 2 });
/** Long side of the drawing buffer, in device pixels: soft light needs no more, and more costs battery. */
export const MAX_SIDE = 960;
/** A stage line below the bottom edge: the light covers the whole view. */
export const WHOLE_VIEW = 2;

const UNIFORMS = ['uVideoSize', 'uView', 'uMirror', 'uTime', 'uPulse', 'uWave', 'uSound', 'uNotes', 'uBlooms', 'uBloomColors', 'uAmount', 'uPrism', 'uGlitch',
  'uDream', 'uKaleido', 'uLine', 'uRects', 'uRectCount', 'uPeople', 'uHasPeople', 'uPeopleBefore', 'uPeopleTurn'];
const PEOPLE_TURN_S = 0.09; // outlines come about ten times a second: ease from one to the next, so edges do not jump

/** Starts making the program. Asking how it went waits for the GPU's driver (half a second on a slow phone), so that is for checkProgram. */
function beginProgram(gl) {
  const program = gl.createProgram();
  const shaders = [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]].map(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.linkProgram(program);
  return { program, shaders };
}

/** Throws when the program cannot be used. */
function checkProgram(gl, { program, shaders }) {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const broken = shaders.find((shader) => !gl.getShaderParameter(shader, gl.COMPILE_STATUS));
    const message = broken ? `did not compile: ${gl.getShaderInfoLog(broken)}` : `did not link: ${gl.getProgramInfoLog(program)}`;
    shaders.forEach((shader) => gl.deleteShader(shader));
    gl.deleteProgram(program);
    throw new Error(`screen effect shader ${message}`);
  }
  shaders.forEach((shader) => gl.deleteShader(shader));
}

/** The drawing-buffer size for a canvas shown at css px on a screen with this pixel ratio. */
export function bufferSize(cssWidth, cssHeight, dpr = 1, maxSide = MAX_SIDE) {
  const longest = Math.max(cssWidth, cssHeight, 1);
  const scale = Math.min(dpr, maxSide / longest);
  return [Math.max(1, Math.round(cssWidth * scale)), Math.max(1, Math.round(cssHeight * scale))];
}

/** 0–1 [x, y, w, h] boxes as the flat array uniform4fv takes, padded to MAX_PLAYERS. */
export function rectArray(boxes) {
  const flat = new Float32Array(MAX_PLAYERS * 4);
  boxes.slice(0, MAX_PLAYERS).forEach((box, i) => flat.set(box, i * 4));
  return flat;
}

const NO_NOTES = new Float32Array(MAX_NOTES * 4);
const NO_BLOOMS = new Float32Array(MAX_BLOOMS * 4);

/**
 * A renderer for one canvas, or null when the browser has no WebGL (the plain camera then shows alone). Where the browser can
 * make the program away from the main thread, draw returns false until it is ready.
 * @param {HTMLCanvasElement} canvas
 * @param {{ onError?: (error: Error) => void }} [options]
 */
export function createFxRenderer(canvas, { onError = null } = {}) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const parallel = gl.getExtension?.('KHR_parallel_shader_compile');
  let made;
  try {
    made = beginProgram(gl); // throws when the GPU has already dropped the context
  } catch (error) {
    onError?.(error);
    return null;
  }
  const { program } = made;
  let where = null; // the places of the uniforms, once the program is ready
  let isBroken = false;

  function finish() {
    try {
      checkProgram(gl, made);
    } catch (error) {
      isBroken = true;
      if (!gl.isContextLost?.()) onError?.(error);
      return;
    }
    where = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
    // Nothing else draws on this canvas, so these stay set.
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.useProgram(program);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  }

  let isLost = false;
  const onLost = (event) => { event.preventDefault(); isLost = true; };
  canvas.addEventListener('webglcontextlost', onLost);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one triangle covers the view
  if (!parallel) finish();
  if (isBroken) {
    canvas.removeEventListener('webglcontextlost', onLost);
    return null;
  }

  /** A texture for one outline of the people, kept on its own unit. */
  function outlineTexture(unit) {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return texture;
  }
  const textures = [outlineTexture(0), outlineTexture(1)];
  let shownPeople = null;
  let newest = 0; // which texture holds the latest outline; the other holds the one before
  let turnedAt = -Infinity;

  /** Puts a new outline of the people into the older texture; false while there is none. */
  function showPeople(people, now) {
    if (!people?.mask) {
      shownPeople = null;
      return false;
    }
    if (people.mask !== shownPeople) {
      const upload = (unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, MASK_SIDE, MASK_SIDE, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, people.mask);
      };
      const isFirst = shownPeople === null;
      newest = 1 - newest;
      upload(newest);
      if (isFirst) upload(1 - newest); // nothing to ease from
      turnedAt = isFirst ? -Infinity : now;
      shownPeople = people.mask;
    }
    return true;
  }

  /**
   * Draw one frame. Returns false when the GPU dropped the context.
   * @param {object} u settings: see the uniforms in fxShader.js (time in s, view in CSS px, video as { width, height },
   *   buffer as [width, height] to draw at another size than the view asks for,
   *   boxes as 0–1 [x, y, w, h] in the video, people as { mask, version } from usePersonMask)
   */
  function draw(u) {
    if (isLost || isBroken) return false;
    if (!where) {
      if (!gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return false;
      finish();
      if (isBroken) return false;
    }
    const [width, height] = u.buffer ?? bufferSize(u.view[0], u.view[1], u.dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    const [videoWidth, videoHeight] = u.video?.width > 0 ? [u.video.width, u.video.height] : u.view;
    const now = performance.now() / 1000; // not u.time: Reduce Motion holds that still
    const hasPeople = showPeople(u.people, now);
    gl.uniform2f(where.uVideoSize, videoWidth, videoHeight);
    gl.uniform2f(where.uView, u.view[0], u.view[1]);
    gl.uniform1f(where.uMirror, u.mirror ? 1 : 0);
    gl.uniform1f(where.uTime, u.time);
    gl.uniform1f(where.uPulse, u.pulse);
    gl.uniform1f(where.uWave, u.wave ?? 1);
    gl.uniform4fv(where.uSound, u.tint ?? [0, 0, 0, 0.5]);
    gl.uniform4fv(where.uNotes, u.notes ?? NO_NOTES);
    gl.uniform4fv(where.uBlooms, u.blooms?.places ?? NO_BLOOMS);
    gl.uniform4fv(where.uBloomColors, u.blooms?.colors ?? NO_BLOOMS);
    gl.uniform1f(where.uAmount, u.amount);
    gl.uniform1f(where.uPrism, u.fx.prism);
    gl.uniform1f(where.uGlitch, u.fx.glitch);
    gl.uniform1f(where.uDream, u.fx.dream);
    gl.uniform1f(where.uKaleido, u.fx.kaleido);
    gl.uniform1f(where.uLine, u.line);
    gl.uniform4fv(where.uRects, rectArray(u.boxes));
    gl.uniform1f(where.uRectCount, Math.min(u.boxes.length, MAX_PLAYERS));
    gl.uniform1i(where.uPeople, newest);
    gl.uniform1i(where.uPeopleBefore, 1 - newest);
    gl.uniform1f(where.uPeopleTurn, Math.min(1, (now - turnedAt) / PEOPLE_TURN_S));
    gl.uniform1f(where.uHasPeople, hasPeople ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  function dispose() {
    canvas.removeEventListener('webglcontextlost', onLost);
    if (isLost || isBroken) return;
    gl.deleteBuffer(buffer);
    textures.forEach((texture) => gl.deleteTexture(texture));
    gl.deleteProgram(program);
  }

  return { draw, dispose, get isLost() { return isLost; } };
}
