// Draws one of the looks in visionShader.js on a transparent canvas. A look's program is made the first time it is
// chosen, and away from the main thread where the browser can.
import { noteColor } from '../../harmony/palette.js';
import { bufferSize } from '../fxRenderer.js';
import { VERTEX } from '../fxShader.js';
import { HISTORY, ROWS } from './songGrowth.js';
import { FRAGMENTS } from './visionShader.js';

const UNIFORMS = ['uView', 'uSpot', 'uPixel', 'uTime', 'uBeat', 'uPulse', 'uFlash', 'uAmount', 'uHistory', 'uShape', 'uHeart', 'uEdge'];
const MAX_SIDE = 2880;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** A renderer for one canvas, or null when the browser has no WebGL (the plain camera then shows alone). */
export function createVisionRenderer(canvas, { onError = (error) => console.error(error) } = {}) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  let isLost = false;
  const onLost = (event) => { event.preventDefault(); isLost = true; };
  canvas.addEventListener('webglcontextlost', onLost);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one triangle covers the view
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, HISTORY, ROWS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  let shownVersion = -1;

  const looks = new Map(); // look → { program, where (once ready), isBroken }

  function begin(look) {
    const program = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENTS[look]]].map(([type, source]) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.bindAttribLocation(program, 0, 'aPos');
    gl.linkProgram(program);
    const entry = { program, shaders, where: null, isBroken: false };
    looks.set(look, entry);
    return entry;
  }

  /** The look's program once it can draw; null while the browser is still making it, or when it cannot. */
  function ready(look) {
    const entry = looks.get(look) ?? begin(look);
    if (entry.where || entry.isBroken) return entry.isBroken ? null : entry;
    if (parallel && !gl.getProgramParameter(entry.program, parallel.COMPLETION_STATUS_KHR)) return null;
    if (!gl.getProgramParameter(entry.program, gl.LINK_STATUS)) {
      entry.isBroken = true;
      if (!gl.isContextLost()) onError(new Error(`the look "${look}" did not compile: ${entry.shaders.map((s) => gl.getShaderInfoLog(s)).join(' ')}${gl.getProgramInfoLog(entry.program)}`));
      return null;
    }
    entry.shaders.forEach((shader) => gl.deleteShader(shader));
    entry.where = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(entry.program, name)]));
    return entry;
  }

  /**
   * One frame; false when nothing could be drawn (yet).
   * u: { view, dpr, spot, time, beat, pulse, isFlashOn, amount, growth, shape: { petals, point, seed }, still }
   *   still: a finished flower's { heart, edge }
   */
  function draw(look, u) {
    if (isLost) return false;
    const entry = ready(look);
    if (!entry) return false;
    const { program, where } = entry;
    const [width, height] = bufferSize(u.view[0], u.view[1], u.dpr, MAX_SIDE);
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    if (u.growth && u.growth.version !== shownVersion) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, HISTORY, ROWS, gl.RGBA, gl.UNSIGNED_BYTE, u.growth.history);
      shownVersion = u.growth.version;
    }
    gl.uniform1i(where.uHistory, 0);
    gl.uniform2f(where.uView, u.view[0], u.view[1]);
    gl.uniform2f(where.uSpot, u.spot[0], u.spot[1]);
    gl.uniform1f(where.uPixel, 1 / Math.min(width, height));
    gl.uniform1f(where.uTime, u.time);
    gl.uniform1f(where.uBeat, u.beat);
    gl.uniform1f(where.uPulse, u.pulse);
    gl.uniform1f(where.uFlash, u.isFlashOn ? 1 : 0);
    gl.uniform1f(where.uAmount, u.amount);
    gl.uniform4f(where.uShape, u.shape.petals, u.shape.point, u.shape.seed, u.still ? 1 : 0);
    gl.uniform3fv(where.uHeart, rgb(noteColor(u.still?.heart ?? 0)));
    gl.uniform3fv(where.uEdge, rgb(noteColor(u.still?.edge ?? 0)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  function dispose() {
    canvas.removeEventListener('webglcontextlost', onLost);
    if (isLost) return;
    looks.forEach(({ program }) => gl.deleteProgram(program));
    gl.deleteTexture(texture);
  }
  return { draw, dispose, get isLost() { return isLost; } };
}
