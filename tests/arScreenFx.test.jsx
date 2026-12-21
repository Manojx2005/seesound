// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CrowdLine } from '../src/ar/CrowdLine.jsx';
import { HudBottom, HudTop, StatusPill } from '../src/ar/ArHud.jsx';
import { MASK, MAX_SIDE, bufferSize, createFxRenderer, rectArray } from '../src/ar/fxRenderer.js';
import {
  AR_MODEL_ID, DETECT_EVERY_MS, HOLD_MS, MAX_PLAYERS, SLOW_MS,
  canRunDetector, coverScale, detectorDevice, holdPlayers, nextDetectDelay, padBox, performerBoxes, stageBottom, unionBox, videoYToView,
} from '../src/ar/playerMask.js';
import { ScreenFx, maskFor } from '../src/ar/ScreenFx.jsx';
import {
  BOKEH, DEFAULT_CROWD_LINE, DEFAULT_EFFECT, DEFAULT_TARGET, EFFECTS, PULSE_MS, STORAGE_KEYS, STREAKS,
  beatPulse, clampCrowdLine, fadeToward, isMusicPlaying, leakColors, pulseZoom, readFxSettings, saveFxSetting, shaderSettings,
} from '../src/ar/screenFx.js';
import { useMusicGate } from '../src/ar/useMusicGate.js';
import { grabFrame, usePlayerDetector } from '../src/ar/usePlayerDetector.js';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe('screen effect settings', () => {
  it('has the four designed effects plus off, each with shader settings', () => {
    expect(EFFECTS).toEqual(['off', 'prism', 'glitch', 'dream', 'kaleido']);
    expect(shaderSettings('glitch')).toMatchObject({ split: 9, glitch: 1 });
    expect(shaderSettings('nope')).toEqual(shaderSettings(DEFAULT_EFFECT));
    expect(shaderSettings('off')).toMatchObject({ split: 0, bloom: 0, grain: 0 });
    expect(leakColors('prism')).toHaveLength(2);
    expect(leakColors('glitch')).toBeNull();
  });

  it('places overlays as fractions of the view, so every screen and orientation uses one table', () => {
    for (const spot of [...STREAKS, ...BOKEH]) {
      expect(spot.x).toBeGreaterThan(0);
      expect(spot.x).toBeLessThan(1);
      expect(spot.y).toBeGreaterThan(0);
      expect(spot.y).toBeLessThan(1);
    }
    expect(BOKEH[0].x).toBeCloseTo(40 / 390);
  });

  it('pulses on a beat and eases back over one beat', () => {
    expect(beatPulse(1000, 1000)).toBe(1);
    expect(beatPulse(1000 + PULSE_MS / 2, 1000)).toBeCloseTo(0.25);
    expect(beatPulse(1000 + PULSE_MS, 1000)).toBe(0);
    expect(beatPulse(900, 1000)).toBe(0); // not due yet
    expect(beatPulse(1000, null)).toBe(0);
    expect(pulseZoom(1)).toBeCloseTo(1.05);
  });

  it('counts music as playing only when sound is heard and judged to be music', () => {
    expect(isMusicPlaying('listening', true)).toBe(true);
    expect(isMusicPlaying('silent', true)).toBe(false);
    expect(isMusicPlaying('listening', false)).toBe(false);
  });

  it('fades the effect strength toward its target and snaps when close', () => {
    expect(fadeToward(0, 1, 225, 450)).toBeCloseTo(0.5);
    expect(fadeToward(0.999, 1, 16)).toBe(1);
    expect(fadeToward(1, 0, 10_000)).toBe(0);
    expect(fadeToward(0.5, 1, -5)).toBe(0.5);
  });

  it('keeps the crowd line in range', () => {
    expect(clampCrowdLine(0)).toBe(0.3);
    expect(clampCrowdLine(2)).toBe(0.95);
    expect(clampCrowdLine(Number.NaN)).toBe(DEFAULT_CROWD_LINE);
  });

  it('remembers the effect, the target and the crowd line, ignoring bad saved values', () => {
    expect(readFxSettings()).toEqual({ effect: DEFAULT_EFFECT, target: DEFAULT_TARGET, crowdLine: DEFAULT_CROWD_LINE, showScore: false });
    saveFxSetting('effect', 'dream');
    saveFxSetting('target', 'speaker');
    saveFxSetting('crowdLine', 0.5);
    saveFxSetting('showScore', true);
    expect(readFxSettings()).toEqual({ effect: 'dream', target: 'speaker', crowdLine: 0.5, showScore: true });
    localStorage.setItem(STORAGE_KEYS.effect, 'sparkles');
    localStorage.setItem(STORAGE_KEYS.target, 'radio');
    expect(readFxSettings()).toMatchObject({ effect: DEFAULT_EFFECT, target: DEFAULT_TARGET });
    expect(() => saveFxSetting('colour', 1)).toThrow(/unknown AR effect setting/);
  });

  it('survives blocked storage', () => {
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(readFxSettings(blocked).effect).toBe(DEFAULT_EFFECT);
    expect(() => saveFxSetting('effect', 'prism', blocked)).not.toThrow();
  });
});

describe('player mask', () => {
  it('runs the detector only on phones that can afford it', () => {
    expect(canRunDetector({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe(true);
    expect(canRunDetector({ hardwareConcurrency: 8 })).toBe(true); // Safari: no deviceMemory
    expect(canRunDetector({ hardwareConcurrency: 2, deviceMemory: 8 })).toBe(false);
    expect(canRunDetector({ hardwareConcurrency: 8, deviceMemory: 2 })).toBe(false);
    expect(canRunDetector({ hardwareConcurrency: 8, connection: { saveData: true } })).toBe(false);
    expect(canRunDetector(null)).toBe(false);
    expect(detectorDevice({ gpu: {} })).toBe('webgpu');
    expect(detectorDevice({})).toBe('wasm');
    expect(AR_MODEL_ID).toMatch(/dfine/);
  });

  it('joins a player with their instrument and pads the area', () => {
    expect(unionBox([0.2, 0.2, 0.1, 0.3], [0.25, 0.4, 0.3, 0.1])).toEqual([0.2, 0.2, expect.closeTo(0.35), expect.closeTo(0.3)]);
    expect(unionBox([0.1, 0.1, 0.1, 0.1], null)).toEqual([0.1, 0.1, 0.1, 0.1]);
    expect(padBox([0, 0, 1, 1])).toEqual([0, 0, 1, 1]);
    const boxes = performerBoxes([
      { person: { box: [0.1, 0.1, 0.1, 0.2] }, instrument: null },
      { person: { box: [0.5, 0.1, 0.2, 0.4] }, instrument: { box: [0.55, 0.3, 0.3, 0.1] } },
    ]);
    expect(boxes).toHaveLength(2);
    expect(boxes[0][2] * boxes[0][3]).toBeGreaterThan(boxes[1][2] * boxes[1][3]); // biggest first
    const many = Array.from({ length: 12 }, () => ({ person: { box: [0.1, 0.1, 0.1, 0.1] } }));
    expect(performerBoxes(many)).toHaveLength(MAX_PLAYERS);
    expect(performerBoxes()).toEqual([]);
  });

  it('holds the last players briefly when a detection misses them', () => {
    const seen = holdPlayers({ boxes: [], targets: [], seenAt: 0 }, [[0, 0, 1, 1]], 1000);
    expect(seen).toEqual({ boxes: [[0, 0, 1, 1]], targets: [], seenAt: 1000 });
    expect(holdPlayers(seen, [], 1000 + HOLD_MS)).toBe(seen);
    expect(holdPlayers(seen, [], 1001 + HOLD_MS)).toEqual({ boxes: [], targets: [], seenAt: 1000 });
    // A loudspeaker alone (no players) still counts as something seen.
    const speaker = [{ box: [0.1, 0.1, 0.2, 0.3], isSinger: false }];
    expect(holdPlayers(seen, [], 5000, speaker)).toEqual({ boxes: [], targets: speaker, seenAt: 5000 });
  });

  it('maps video positions through the cover crop and finds the stage bottom', () => {
    expect(coverScale({ width: 16, height: 9 }, { width: 9, height: 16 })[1]).toBe(1); // portrait phone crops the sides
    expect(coverScale({ width: 9, height: 16 }, { width: 16, height: 9 })[0]).toBe(1);
    const video = { width: 1280, height: 720 };
    const wide = { width: 1280, height: 360 }; // shows the middle half of the video's height
    expect(videoYToView(0.75, video, wide)).toBeCloseTo(1);
    expect(stageBottom([[0.1, 0.2, 0.2, 0.3]], video, video)).toBeCloseTo(0.5);
    expect(stageBottom([], video, video, 0.6)).toBe(0.6);
    expect(stageBottom([[0, 0, 1, 1]], null, video, 0.6)).toBe(0.6);
  });

  it('backs off after a slow detection', () => {
    expect(nextDetectDelay(100)).toBe(DETECT_EVERY_MS);
    expect(nextDetectDelay(SLOW_MS + 1000)).toBe((SLOW_MS + 1000) * 2);
  });
});

function fakeGl({ compiles = true, links = true } = {}) {
  const calls = [];
  const fn = (name, value) => vi.fn((...args) => { calls.push([name, ...args]); return value; });
  return {
    calls,
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4, ARRAY_BUFFER: 5, STATIC_DRAW: 6, TEXTURE_2D: 7,
    TEXTURE_WRAP_S: 8, TEXTURE_WRAP_T: 9, CLAMP_TO_EDGE: 10, TEXTURE_MIN_FILTER: 11, TEXTURE_MAG_FILTER: 12, LINEAR: 13,
    TEXTURE0: 14, RGB: 15, UNSIGNED_BYTE: 16, FLOAT: 17, TRIANGLES: 18,
    createShader: fn('createShader', {}), shaderSource: fn('shaderSource'), compileShader: fn('compileShader'),
    getShaderParameter: fn('getShaderParameter', compiles), getShaderInfoLog: fn('getShaderInfoLog', 'bad shader'), deleteShader: fn('deleteShader'),
    createProgram: fn('createProgram', {}), attachShader: fn('attachShader'), linkProgram: fn('linkProgram'),
    getProgramParameter: fn('getProgramParameter', links), getProgramInfoLog: fn('getProgramInfoLog', 'bad link'), deleteProgram: fn('deleteProgram'),
    getUniformLocation: vi.fn((program, name) => name), getAttribLocation: fn('getAttribLocation', 0),
    createBuffer: fn('createBuffer', {}), bindBuffer: fn('bindBuffer'), bufferData: fn('bufferData'), deleteBuffer: fn('deleteBuffer'),
    createTexture: fn('createTexture', {}), bindTexture: fn('bindTexture'), texParameteri: fn('texParameteri'), deleteTexture: fn('deleteTexture'),
    viewport: fn('viewport'), useProgram: fn('useProgram'), enableVertexAttribArray: fn('enableVertexAttribArray'),
    vertexAttribPointer: fn('vertexAttribPointer'), activeTexture: fn('activeTexture'), texImage2D: fn('texImage2D'),
    uniform1i: fn('uniform1i'), uniform1f: fn('uniform1f'), uniform2f: fn('uniform2f'), uniform4fv: fn('uniform4fv'), drawArrays: fn('drawArrays'),
  };
}

function fakeCanvas(gl) {
  const listeners = new Map();
  return {
    width: 0, height: 0,
    getContext: vi.fn(() => gl),
    addEventListener: vi.fn((type, f) => listeners.set(type, f)),
    removeEventListener: vi.fn((type) => listeners.delete(type)),
    fire: (type) => listeners.get(type)?.({ preventDefault() {} }),
  };
}

const VIDEO = { readyState: 4, videoWidth: 1280, videoHeight: 720 };
const FRAME = {
  view: [390, 844], dpr: 3, mirror: true, time: 1, pulse: 0.5, amount: 1,
  fx: shaderSettings('prism'), mask: MASK.players, line: 0.7, boxes: [[0.1, 0.1, 0.2, 0.5]],
};

describe('WebGL renderer', () => {
  it('caps the drawing buffer at MAX_SIDE device pixels', () => {
    expect(bufferSize(390, 844, 3)).toEqual([Math.round(390 * (MAX_SIDE / 844)), MAX_SIDE]);
    expect(bufferSize(200, 100, 1)).toEqual([200, 100]);
    expect(rectArray([[0.1, 0.2, 0.3, 0.4]]).slice(0, 4)).toEqual(new Float32Array([0.1, 0.2, 0.3, 0.4]));
    expect(rectArray([])).toHaveLength(MAX_PLAYERS * 4);
  });

  it('draws the camera frame with every setting the shader needs', () => {
    const gl = fakeGl();
    const canvas = fakeCanvas(gl);
    const renderer = createFxRenderer(canvas);
    expect(renderer.draw(VIDEO, FRAME)).toBe(true);
    expect(canvas.height).toBe(MAX_SIDE);
    expect(gl.uniform1f).toHaveBeenCalledWith('uMirror', 1);
    expect(gl.uniform1f).toHaveBeenCalledWith('uMaskMode', MASK.players);
    expect(gl.uniform1f).toHaveBeenCalledWith('uRectCount', 1);
    expect(gl.uniform2f).toHaveBeenCalledWith('uVideoSize', 1280, 720);
    expect(gl.drawArrays).toHaveBeenCalledWith(gl.TRIANGLES, 0, 3);
    renderer.draw(VIDEO, { ...FRAME, mirror: false });
    expect(gl.uniform1f).toHaveBeenCalledWith('uMirror', 0);
    renderer.dispose();
    expect(gl.deleteProgram).toHaveBeenCalled();
  });

  it('skips frames before the camera has one, and stops after the GPU drops the context', () => {
    const gl = fakeGl();
    const canvas = fakeCanvas(gl);
    const renderer = createFxRenderer(canvas);
    expect(renderer.draw({ readyState: 1, videoWidth: 0 }, FRAME)).toBe(false);
    expect(renderer.draw(null, FRAME)).toBe(false);
    canvas.fire('webglcontextlost');
    expect(renderer.isLost).toBe(true);
    expect(renderer.draw(VIDEO, FRAME)).toBe(false);
    renderer.dispose();
    expect(gl.deleteProgram).not.toHaveBeenCalled();
  });

  it('reports a frame upload failure (a tainted or closed video) instead of throwing', () => {
    const gl = fakeGl();
    gl.texImage2D = vi.fn(() => { throw new Error('SecurityError'); });
    const onError = vi.fn();
    const renderer = createFxRenderer(fakeCanvas(gl), { onError });
    expect(renderer.draw(VIDEO, FRAME)).toBe(false);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'SecurityError' }));
  });

  it('returns null without WebGL or when the shader fails, so the plain camera shows', () => {
    expect(createFxRenderer(fakeCanvas(null))).toBeNull();
    const onError = vi.fn();
    expect(createFxRenderer(fakeCanvas(fakeGl({ compiles: false })), { onError })).toBeNull();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/did not compile: bad shader/) }));
    expect(createFxRenderer(fakeCanvas(fakeGl({ links: false })), { onError })).toBeNull();
    expect(onError).toHaveBeenLastCalledWith(expect.objectContaining({ message: expect.stringMatching(/did not link: bad link/) }));
  });
});

describe('useMusicGate', () => {
  it('turns on at once and off only after the hold', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ on }) => useMusicGate(on, 1000), { initialProps: { on: false } });
    expect(result.current).toBe(false);
    rerender({ on: true });
    expect(result.current).toBe(true);
    rerender({ on: false });
    act(() => vi.advanceTimersByTime(900));
    expect(result.current).toBe(true);
    rerender({ on: true });
    rerender({ on: false });
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current).toBe(false);
  });
});

function fakeWorker() {
  const worker = { posted: [], postMessage: vi.fn((m) => worker.posted.push(m)), terminate: vi.fn(), onmessage: null, onerror: null };
  worker.send = (data) => act(() => worker.onmessage({ data }));
  return worker;
}

const STRONG = { hardwareConcurrency: 8, deviceMemory: 8 };
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('usePlayerDetector', () => {
  let video;
  beforeEach(() => {
    video = { current: { readyState: 4, videoWidth: 1280, videoHeight: 720 } };
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() }));
    HTMLCanvasElement.prototype.toBlob = vi.fn(function toBlob(done) { done(new Blob(['jpg'])); });
  });

  it('stays off when disabled and says when the phone is too weak', () => {
    const { result, rerender } = renderHook(({ on, nav }) => usePlayerDetector(video, on, { nav, createWorker: fakeWorker }), { initialProps: { on: false, nav: STRONG } });
    expect(result.current.status).toBe('off');
    rerender({ on: true, nav: { hardwareConcurrency: 2 } });
    expect(result.current.status).toBe('unavailable');
  });

  it('loads the model, sends small frames and turns the performers into player areas', async () => {
    vi.useFakeTimers();
    const worker = fakeWorker();
    const { result } = renderHook(() => usePlayerDetector(video, true, { nav: STRONG, createWorker: () => worker }));
    expect(result.current.status).toBe('loading');
    expect(worker.posted[0]).toEqual({ type: 'load', modelId: AR_MODEL_ID, device: 'wasm' });
    worker.send({ type: 'progress', loaded: 1, total: 2 });
    worker.send({ type: 'ready' });
    await act(async () => { vi.advanceTimersByTime(0); });
    await flush();
    const detect = worker.posted.find((m) => m.type === 'detect');
    expect(detect).toMatchObject({ type: 'detect', id: 1 });
    // A guitarist: person + electric guitar, labelled with class names (as oracle detections are).
    const raw = [
      { label: 'Person', score: 0.9, box: { xmin: 100, ymin: 50, xmax: 200, ymax: 300 } },
      { label: 'Electric guitar', score: 0.8, box: { xmin: 110, ymin: 150, xmax: 260, ymax: 220 } },
    ];
    worker.send({ type: 'result', id: 1, width: 480, height: 270, raw, ms: 200 });
    expect(result.current.status).toBe('ready');
    expect(result.current.boxes).toHaveLength(1);
    expect(result.current.targets).toEqual([{ box: expect.any(Array), isSinger: false }]);
    worker.send({ type: 'error', id: 2, message: 'one bad frame' });
    expect(result.current.status).toBe('ready');
  });

  it('falls back to the crowd line after two slow detections', () => {
    const worker = fakeWorker();
    const { result } = renderHook(() => usePlayerDetector(video, true, { nav: STRONG, createWorker: () => worker }));
    worker.send({ type: 'ready' });
    worker.send({ type: 'result', id: 1, width: 480, height: 270, raw: [], ms: SLOW_MS + 1 });
    worker.send({ type: 'result', id: 2, width: 480, height: 270, raw: [], ms: SLOW_MS + 1 });
    expect(result.current).toEqual({ status: 'slow', boxes: [], targets: [], error: null });
    expect(worker.terminate).toHaveBeenCalled();
    worker.send({ type: 'ready' }); // ignored once stopped
    expect(result.current.status).toBe('slow');
  });

  it('reports load errors and crashes', () => {
    const worker = fakeWorker();
    const { result, unmount } = renderHook(() => usePlayerDetector(video, true, { nav: STRONG, createWorker: () => worker }));
    worker.send({ type: 'error', message: 'offline' });
    expect(result.current).toEqual({ status: 'error', boxes: [], targets: [], error: 'offline' });
    unmount();

    const crashing = fakeWorker();
    const second = renderHook(() => usePlayerDetector(video, true, { nav: STRONG, createWorker: () => crashing }));
    act(() => crashing.onerror({}));
    expect(second.result.current).toMatchObject({ status: 'error', error: 'the detector stopped' });

    const broken = renderHook(() => usePlayerDetector(video, true, { nav: STRONG, createWorker: () => { throw new Error('no workers'); } }));
    expect(broken.result.current).toMatchObject({ status: 'error', error: 'no workers' });
  });

  it('waits for a camera frame before sending one', async () => {
    vi.useFakeTimers();
    const worker = fakeWorker();
    const empty = { current: { readyState: 0, videoWidth: 0, videoHeight: 0 } };
    renderHook(() => usePlayerDetector(empty, true, { nav: STRONG, createWorker: () => worker }));
    worker.send({ type: 'ready' });
    await act(async () => { vi.advanceTimersByTime(0); });
    await flush();
    expect(worker.posted.some((m) => m.type === 'detect')).toBe(false);
    expect(await grabFrame(null)).toBeNull();
  });
});

describe('ScreenFx', () => {
  const ref = { current: null };

  it('chooses the whole view for a speaker, the players when found, else the stage', () => {
    expect(maskFor('speaker', [[0, 0, 1, 1]])).toBe(MASK.all);
    expect(maskFor('band', [[0, 0, 1, 1]])).toBe(MASK.players);
    expect(maskFor('band', [])).toBe(MASK.stage);
  });

  it('draws nothing when the effect is off', () => {
    const { container } = render(<ScreenFx videoRef={ref} effect="off" target="band" isMusicOn beat={null} isMirrored={false} hasCamera={false} crowdLine={0.7} boxes={[]} />);
    expect(container.querySelector('.screen-fx')).toBeNull();
  });

  it('keeps the sparkles above the crowd line for a band, everywhere for a speaker, and fades with the music', () => {
    const { container, rerender } = render(<ScreenFx videoRef={ref} effect="prism" target="band" isMusicOn={false} beat={null} isMirrored={false} hasCamera={false} crowdLine={0.6} boxes={[]} />);
    const overlays = container.querySelector('.fx-overlays');
    expect(overlays.dataset.on).toBe('false');
    expect(overlays.style.getPropertyValue('--stage-bottom')).toBe('60.0%');
    expect(container.querySelectorAll('.fx-bokeh')).toHaveLength(BOKEH.length);
    expect(container.querySelectorAll('.fx-leak')).toHaveLength(2);
    rerender(<ScreenFx videoRef={ref} effect="prism" target="speaker" isMusicOn beat={{ flashAt: 10 }} isMirrored={false} hasCamera={false} crowdLine={0.6} boxes={[]} />);
    expect(container.querySelector('.fx-overlays').style.getPropertyValue('--stage-bottom')).toBe('100.0%');
    expect(container.querySelector('.fx-overlays').dataset.on).toBe('true');
    expect(container.querySelector('.screen-fx').dataset.mask).toBe(String(MASK.all));
    rerender(<ScreenFx videoRef={ref} effect="glitch" target="band" isMusicOn beat={null} isMirrored={false} hasCamera={false} crowdLine={0.6} boxes={[]} />);
    expect(container.querySelectorAll('.fx-bokeh')).toHaveLength(0); // glitch has no leaks or sparkles
  });

  it('shows the plain camera when the browser has no WebGL', () => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null);
    const { container } = render(<ScreenFx videoRef={ref} effect="dream" target="band" isMusicOn beat={null} isMirrored hasCamera crowdLine={0.7} boxes={[]} />);
    expect(container.querySelector('.fx-canvas').classList.contains('is-on')).toBe(false);
  });

  it('runs the draw loop through the renderer and stops it on unmount', () => {
    const gl = fakeGl();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => gl);
    const frames = [];
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((f) => { frames.push(f); return frames.length; });
    const cancel = vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});
    const videoRef = { current: VIDEO };
    const { container, unmount } = render(<ScreenFx videoRef={videoRef} effect="kaleido" target="band" isMusicOn beat={{ flashAt: 0 }} isMirrored={false} hasCamera crowdLine={0.7} boxes={[[0.1, 0.1, 0.3, 0.5]]} />);
    act(() => frames.at(-1)(performance.now() + 500));
    expect(gl.drawArrays).toHaveBeenCalled();
    expect(container.querySelector('.fx-canvas').classList.contains('is-on')).toBe(true);
    unmount();
    expect(cancel).toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

describe('HUD and CrowdLine', () => {
  it('shows the four designed effects in one bar and a round stop button', () => {
    const onEffect = vi.fn();
    const onStop = vi.fn();
    render(<HudBottom effect="prism" onEffect={onEffect} onStop={onStop} />);
    const bar = screen.getByRole('group', { name: 'Screen effect' });
    expect([...bar.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Prism', 'Glitch', 'Dream', 'Kaleido']);
    expect(screen.getByRole('button', { name: 'Prism' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Glitch' }));
    expect(onEffect).toHaveBeenCalledWith('glitch');
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(onStop).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Resume' })).toBeNull();
  });

  it('reads one value at a glance: the chord while music plays, else why it is quiet', () => {
    const chord = { root: 9, quality: 'minor' };
    const { rerender } = render(<StatusPill chord={chord} isMusicOn fallback="Waiting for music" />);
    expect(screen.getByRole('status').textContent).toBe('Am');
    rerender(<StatusPill chord={null} isMusicOn fallback="Waiting for music" />);
    expect(screen.getByRole('status').textContent).toBe('…');
    rerender(<StatusPill chord={chord} isMusicOn={false} fallback="Waiting for music" />);
    expect(screen.getByRole('status').textContent).toBe('Waiting for music');
  });

  it('offers full screen only where the browser allows it', () => {
    const toggle = vi.fn();
    const { rerender } = render(<HudTop chord={null} isMusicOn={false} fallback="" effect="dream" isSettingsOpen={false} onSettings={vi.fn()} fullscreen={{ isSupported: true, isOn: false, toggle }} />);
    expect(screen.getByText('Dream')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(toggle).toHaveBeenCalled();
    rerender(<HudTop chord={null} isMusicOn={false} fallback="" effect="dream" isSettingsOpen={false} onSettings={vi.fn()} fullscreen={{ isSupported: true, isOn: true, toggle }} />);
    expect(screen.getByRole('button', { name: 'Leave full screen' })).toBeTruthy();
    rerender(<HudTop chord={null} isMusicOn={false} fallback="" effect="dream" isSettingsOpen={false} onSettings={vi.fn()} fullscreen={{ isSupported: false, isOn: false, toggle }} />);
    expect(screen.queryByRole('button', { name: /full screen/i })).toBeNull();
  });

  it('moves the crowd line by dragging and with the keyboard', () => {
    const onChange = vi.fn();
    render(<CrowdLine value={0.7} onChange={onChange} />);
    const handle = screen.getByRole('slider', { name: 'Stage and audience line' });
    expect(handle.getAttribute('aria-valuenow')).toBe('70');
    expect(handle.getAttribute('aria-valuetext')).toBe('Bottom 30% is audience');
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(onChange).toHaveBeenLastCalledWith(expect.closeTo(0.68));
    fireEvent.keyDown(handle, { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith(0.95);
    fireEvent.keyDown(handle, { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith(0.3);
    const calls = onChange.mock.calls.length;
    fireEvent.keyDown(handle, { key: 'a' });
    expect(onChange.mock.calls.length).toBe(calls);
    const height = window.innerHeight;
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: height * 0.5 });
    expect(onChange).toHaveBeenLastCalledWith(expect.closeTo(0.5));
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: height * 0.6 });
    expect(onChange).toHaveBeenLastCalledWith(expect.closeTo(0.6));
    fireEvent.pointerUp(handle, { pointerId: 1 });
    const afterUp = onChange.mock.calls.length;
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: height * 0.8 });
    expect(onChange.mock.calls.length).toBe(afterUp);
  });
});

describe('debug overlay: players row', () => {
  it('says what the detector is doing', async () => {
    const { debugRows } = await import('../src/ar/debugStats.js');
    const row = (players) => debugRows({ players }).find((r) => r.id === 'players')?.value;
    expect(row({ status: 'off', boxes: [] })).toBe('—');
    expect(row({ status: 'ready', boxes: [[0, 0, 1, 1], [0, 0, 1, 1]] })).toBe('2 · detector on');
    expect(row({ status: 'slow', boxes: [] })).toBe('too slow: crowd line');
    expect(debugRows({}).some((r) => r.id === 'players')).toBe(false);
  });
});
