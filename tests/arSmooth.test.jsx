// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDrawGovernor } from '../src/ar/FxCanvas.jsx';
import { StageLight } from '../src/ar/StageLight.jsx';
import { beamTransform, glide, hasArrived } from '../src/ar/beamGlide.js';
import { serveDetector } from '../src/vision/serveDetector.js';

const run = (state, target, fps, seconds) => {
  let now = state;
  const path = [];
  for (let i = 0; i < seconds * fps; i += 1) { now = glide(now, target, 1 / fps); path.push(now.at[0]); }
  return { now, path };
};

describe('glide', () => {
  it('reaches the person without swinging past, in the same time at any frame rate', () => {
    const start = { at: [0], speed: [0] };
    const { now, path } = run(start, [100], 60, 1);
    expect(hasArrived(now, [100])).toBe(true);
    expect(Math.max(...path)).toBeLessThanOrEqual(100);
    path.slice(1).forEach((x, i) => expect(x).toBeGreaterThanOrEqual(path[i]));
    expect(run(start, [100], 30, 0.2).now.at[0]).toBeCloseTo(run(start, [100], 120, 0.2).now.at[0], 6);
  });

  it('keeps its speed when the target moves on, so a walking person is followed without steps', () => {
    let state = { at: [0], speed: [0] };
    const moves = [];
    for (let i = 0; i < 120; i += 1) { // the person walks 20 % a second, seen every 7th frame
      const before = state.at[0];
      state = glide(state, [Math.floor(i / 7) * 7 * (20 / 60)], 1 / 60);
      if (i > 40) moves.push(state.at[0] - before);
    }
    expect(Math.min(...moves)).toBeGreaterThan(0.1); // never stands still between looks
    expect(Math.max(...moves)).toBeLessThan(0.7);
  });
});

describe('stage light movement', () => {
  let frames;
  beforeEach(() => {
    frames = [];
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((f) => frames.push(f));
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  const person = (x) => [{ id: 3, x, y: 20, w: 20, h: 60 }];
  const beam = (container) => container.querySelector('.stage-beam').style.transform;
  const light = (x) => <StageLight chord={null} musicalKey={null} beat={null} targets={person(x)} />;

  it('starts on a new person, glides to where they went, then rests', () => {
    const { container, rerender } = render(light(10));
    const start = beam(container);
    expect(frames).toHaveLength(0);
    rerender(light(50));
    expect(beam(container)).toBe(start); // no jump on the update itself
    let now = performance.now();
    act(() => { while (frames.length && now < performance.now() + 5000) frames.shift()(now += 16); });
    expect(frames).toHaveLength(0);
    expect(parseFloat(beam(container).slice(10))).toBeCloseTo(10, 1); // the middle of the person, 60 % across
    expect(beamTransform([60, 0, 27, 94])).toBe('translate(10%, 0%) scale(0.27, 1)');
  });
});

describe('createDrawGovernor', () => {
  const feed = (govern, elapsed, count) => { let last; for (let i = 0; i < count; i += 1) last = govern(elapsed); return last; };

  it('draws at 60 frames a second while that is easy, on every common screen', () => {
    for (const elapsed of [16.7, 18.2, 20, 22.2, 26.7]) expect(feed(createDrawGovernor(false), elapsed, 600).frameMs).toBe(15);
    expect(feed(createDrawGovernor(true), 16.7, 600).maxSide).toBe(704);
  });

  it('forgives one long frame, but settles at 30 under load before it gives up sharpness', () => {
    const govern = createDrawGovernor(true);
    govern(90);
    expect(feed(govern, 16.7, 60).frameMs).toBe(15);
    expect(feed(govern, 34, 12)).toEqual({ maxSide: 560, frameMs: 32 });
    expect(feed(govern, 33.3, 600)).toEqual({ maxSide: 704, frameMs: 32 }); // sharp again, still calm
    expect(feed(govern, 70, 40).maxSide).toBe(400);
  });
});

describe('serveDetector', () => {
  class RawImage { constructor(data, width, height) { Object.assign(this, { width, height }); } }
  const settle = () => new Promise((resolve) => { setTimeout(resolve); });
  const start = (run, warmUp = true) => {
    const scope = { posted: [], postMessage: (data) => scope.posted.push(data) };
    serveDetector(scope, { pipeline: async () => run, RawImage, warmUp });
    return scope;
  };
  const load = (device) => ({ data: { type: 'load', modelId: 'onnx-community/dfine_s_obj365-ONNX', device } });

  it('runs once on the GPU before it says ready, and reports a GPU that cannot', async () => {
    const run = vi.fn(async () => []);
    const good = start(run);
    good.onmessage(load('webgpu'));
    await settle();
    expect(run).toHaveBeenCalledOnce();
    expect(good.posted).toEqual([expect.objectContaining({ type: 'ready', device: 'webgpu' })]);

    const bad = start(async () => { throw new Error('kernel missing'); });
    bad.onmessage(load('webgpu'));
    await settle();
    expect(bad.posted).toEqual([{ type: 'error', message: expect.stringContaining('kernel missing') }]);
  });

  it('does not spend a run on the CPU', async () => {
    const run = vi.fn(async () => []);
    const scope = start(run);
    scope.onmessage(load('wasm'));
    await settle();
    expect(run).not.toHaveBeenCalled();
    expect(scope.posted[0].type).toBe('ready');
  });
});
