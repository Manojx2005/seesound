// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MASK_SIDE, maskSections, mergeMasks, toBytes, toPlanes } from '../src/ar/personMask.js';
import { usePersonMask } from '../src/ar/usePersonMask.js';

const COUNT = MASK_SIDE * MASK_SIDE;
const filled = (value) => new Uint8Array(COUNT).fill(value);

describe('people outlines', () => {
  it.each([[844, 390], [390, 844], [1194, 834], [800, 800]])('covers the whole %i × %i view, whole and in closer sections', (width, height) => {
    const [whole, ...sections] = maskSections(width, height);
    expect(whole).toEqual([0, 0, 1, 1]);
    const covers = (px, py) => sections.some(([x, y, w, h]) => px >= x && px <= x + w && py >= y && py <= y + h);
    for (const px of [0, 0.25, 0.5, 0.75, 0.999]) for (const py of [0, 0.5, 0.999]) expect(covers(px, py)).toBe(true);
  });

  it('puts each section in its place and keeps the surest answer', () => {
    const merged = mergeMasks([
      { rect: [0, 0, 1, 1], mask: filled(40) },
      { rect: [0.5, 0, 0.5, 1], mask: filled(200) },
      { rect: [0, 0, 0.5, 1], mask: null }, // not read yet
    ]);
    const at = (x, y) => merged[Math.floor(y * MASK_SIDE) * MASK_SIDE + Math.floor(x * MASK_SIDE)];
    expect([at(0.1, 0.5), at(0.49, 0.9), at(0.51, 0.1), at(0.99, 0.99)]).toEqual([40, 40, 200, 200]);
  });

  it('turns pixels into colour planes and answers into bytes', () => {
    const pixels = new Uint8ClampedArray(COUNT * 4);
    pixels.set([255, 51, 0, 255]);
    const planes = toPlanes(pixels);
    expect([planes[0], planes[COUNT], planes[COUNT * 2]]).toEqual([1, expect.closeTo(0.2), 0]);
    expect([...toBytes(new Float32Array([0, 0.5, 1.2, -1]))]).toEqual([0, 128, 255, 0]);
  });
});

describe('usePersonMask', () => {
  let worker;
  const videoRef = { current: { readyState: 4, videoWidth: 1280, videoHeight: 720 } };
  const start = (props = {}) => renderHook(({ enabled, isMusicOn }) => usePersonMask(videoRef, enabled, isMusicOn, { createWorker: () => worker }),
    { initialProps: { enabled: true, isMusicOn: true, ...props } });
  const send = (data) => act(() => { worker.onmessage({ data }); });

  beforeEach(() => {
    vi.useFakeTimers();
    worker = { postMessage: vi.fn(), terminate: vi.fn() };
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray(COUNT * 4) }) }));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reads the whole view and one section at a time, and keeps the outline in a ref', () => {
    const { result } = start();
    expect(worker.postMessage).not.toHaveBeenCalled(); // waits for the model
    send({ ready: true });
    expect(worker.postMessage.mock.calls[0][0].pictures).toHaveLength(2);
    expect(result.current.current.mask).toBeNull();
    send({ masks: [filled(0), filled(255)] });
    expect(result.current.current.mask).toHaveLength(COUNT);
    expect(result.current.current.mask).toContain(255);
    act(() => vi.advanceTimersByTime(1000));
    expect(worker.postMessage).toHaveBeenCalledTimes(2); // one picture in flight
  });

  it('rests without music', () => {
    const { rerender } = start({ isMusicOn: false });
    send({ ready: true });
    act(() => vi.advanceTimersByTime(2000));
    expect(worker.postMessage).not.toHaveBeenCalled();
    rerender({ enabled: true, isMusicOn: true });
    act(() => vi.advanceTimersByTime(400));
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
  });

  it('clears the outline and stops when the model fails or the camera goes off', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result, unmount } = start();
    send({ ready: true });
    send({ masks: [filled(255), filled(255)] });
    send({ error: 'offline' });
    expect(result.current.current.mask).toBeNull();
    expect(worker.terminate).toHaveBeenCalled();
    unmount();
    expect(start({ enabled: false }).result.current.current.mask).toBeNull();
  });
});
