import { useCallback, useEffect, useState } from 'react';

// The standard Fullscreen API, with the older webkit names some Android browsers and Safari on iPad still use.
// iPhone Safari has neither for pages: there the home-screen app (ar.webmanifest) is the way to lose the browser bar.
const enabled = (doc) => Boolean(doc?.fullscreenEnabled || doc?.webkitFullscreenEnabled);
const current = (doc) => doc?.fullscreenElement ?? doc?.webkitFullscreenElement ?? null;

/**
 * Full screen for the AR page: hides the browser's address bar and buttons for an immersive camera.
 * @returns {{ isSupported: boolean, isOn: boolean, toggle: () => Promise<void> }}
 */
export function useFullscreen(doc = globalThis.document) {
  const [isOn, setOn] = useState(() => Boolean(current(doc)));
  const isSupported = enabled(doc);

  useEffect(() => {
    if (!doc?.addEventListener) return undefined;
    const onChange = () => setOn(Boolean(current(doc)));
    doc.addEventListener('fullscreenchange', onChange);
    doc.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      doc.removeEventListener('fullscreenchange', onChange);
      doc.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, [doc]);

  const toggle = useCallback(async () => {
    try {
      if (current(doc)) {
        await (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc);
        return;
      }
      const root = doc.documentElement;
      await (root.requestFullscreen ?? root.webkitRequestFullscreen)?.call(root, { navigationUI: 'hide' });
    } catch {
      // Refused (no user gesture, or a browser setting): the page simply stays as it is.
    }
  }, [doc]);

  return { isSupported, isOn, toggle };
}
