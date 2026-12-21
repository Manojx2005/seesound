// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFullscreen } from '../src/ar/useFullscreen.js';

function fakeDocument({ enabled = true, webkit = false } = {}) {
  const listeners = new Map();
  const doc = {
    fullscreenElement: null,
    documentElement: {},
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
    fire(type) { listeners.get(type)?.(); },
  };
  const enter = vi.fn(async () => { doc.fullscreenElement = doc.documentElement; doc.fire(webkit ? 'webkitfullscreenchange' : 'fullscreenchange'); });
  const leave = vi.fn(async () => { doc.fullscreenElement = null; doc.fire('fullscreenchange'); });
  if (webkit) {
    doc.webkitFullscreenEnabled = enabled;
    doc.documentElement.webkitRequestFullscreen = enter;
    doc.webkitExitFullscreen = leave;
  } else {
    doc.fullscreenEnabled = enabled;
    doc.documentElement.requestFullscreen = enter;
    doc.exitFullscreen = leave;
  }
  return { doc, enter, leave };
}

describe('useFullscreen', () => {
  it('enters full screen without the browser bars, and leaves it again', async () => {
    const { doc, enter, leave } = fakeDocument();
    const { result } = renderHook(() => useFullscreen(doc));
    expect(result.current).toMatchObject({ isSupported: true, isOn: false });
    await act(() => result.current.toggle());
    expect(enter).toHaveBeenCalledWith({ navigationUI: 'hide' });
    expect(result.current.isOn).toBe(true);
    await act(() => result.current.toggle());
    expect(leave).toHaveBeenCalled();
    expect(result.current.isOn).toBe(false);
  });

  it('uses the older webkit names, and says when the browser has no full screen (iPhone Safari)', async () => {
    const { doc, enter } = fakeDocument({ webkit: true });
    const { result } = renderHook(() => useFullscreen(doc));
    await act(() => result.current.toggle());
    expect(enter).toHaveBeenCalled();
    expect(result.current.isOn).toBe(true);
    const none = fakeDocument({ enabled: false });
    expect(renderHook(() => useFullscreen(none.doc)).result.current.isSupported).toBe(false);
  });

  it('stays put when the browser refuses', async () => {
    const { doc } = fakeDocument();
    doc.documentElement.requestFullscreen = vi.fn().mockRejectedValue(new Error('not allowed'));
    const { result } = renderHook(() => useFullscreen(doc));
    await act(() => result.current.toggle());
    expect(result.current.isOn).toBe(false);
  });
});
