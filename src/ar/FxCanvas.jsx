import { useEffect, useRef, useState } from 'react';
import { createBlooms } from './blooms.js';
import { createFxRenderer } from './fxRenderer.js';
import { isTouchDevice } from './phoneAddress.js';
import { beatPulse, beatWave, fadeToward } from './screenFx.js';
import { watchSize } from './watchSize.js';

const FROZEN_TIME = 1.3; // with Reduce Motion the effects hold one still frame
const SMOOTH_MS = 15; // 60 fps
const EASY_MS = 32; // 30 fps, like the camera: for phones that cannot keep up
const COLOR_BLEND_MS = 200;
const MIN_SIDE = 400; // enough under a moving camera picture; still pages ask for more

/** Moves each value of `current` toward `target` in place (the arrays are reused every frame). */
function blendToward(current, target, blend) {
  for (let i = 0; i < target.length; i += 1) current[i] += (target[i] - current[i]) * blend;
}

/**
 * How often to draw and at what size. Under sustained load it draws 30 times a second instead of 60, and stays there
 * (switching back and forth would show), then gives up pixels, down to minSide; the size climbs again when frames come easily.
 */
export function createDrawGovernor(isPhone, minSide = MIN_SIDE) {
  const ceiling = isPhone ? 704 : 960;
  let maxSide = Math.max(minSide, isPhone ? 560 : 800);
  let frameMs = SMOOTH_MS;
  let slow = 0;
  let fast = 0;
  return (elapsed) => {
    const isEasy = frameMs === EASY_MS;
    slow = elapsed > (isEasy ? 50 : 28) ? slow + 1 : Math.max(0, slow - (isEasy ? 1 : 0.5));
    fast = elapsed < (isEasy ? 39 : 21) ? fast + 1 : 0;
    if (slow >= (isEasy ? 4 : 12)) {
      if (isEasy) maxSide = Math.max(minSide, maxSide - 160);
      frameMs = EASY_MS;
      slow = 0;
      fast = 0;
    } else if (fast >= (isEasy ? 120 : 240)) {
      maxSide = Math.max(minSide, Math.min(ceiling, maxSide + 160));
      fast = 0;
    }
    return { maxSide, frameMs };
  };
}

/** What the renderer needs for one frame, from the latest settings. */
function frameFor(view, s, now, { amount, tint, notes, blooms, maxSide }) {
  return {
    view,
    dpr: Math.min(globalThis.devicePixelRatio || 1, maxSide / Math.max(...view)),
    buffer: s.bufferFor?.(view[0], maxSide), // only still pages set their own
    mirror: s.mirror,
    time: s.isReduced ? FROZEN_TIME : now / 1000,
    pulse: s.isReduced ? 0 : beatPulse(now, s.beatAt),
    wave: s.isReduced || !s.isRippleOn ? 1 : beatWave(now, s.beatAt),
    amount, tint, notes, blooms,
    fx: s.fx, line: s.line, boxes: s.boxes,
    people: s.peopleRef?.current ?? null,
    video: { width: s.videoRef?.current?.videoWidth, height: s.videoRef?.current?.videoHeight },
  };
}

/**
 * The ribbons of sound on a transparent canvas, only while music plays (they fade in and out). The camera underneath
 * keeps its full resolution. The people's outline comes through a ref, so following them
 * never re-renders the page.
 * @param {{ settings: object }} props
 */
export function FxCanvas({ settings }) {
  const canvasRef = useRef(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [isDrawing, setDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let renderer = null;
    let isPagePainted = false;
    const watched = watchSize(canvas);
    const isPhone = isTouchDevice();
    const govern = createDrawGovernor(isPhone, settingsRef.current.minSide);
    const tint = new Float32Array(4);
    const notes = new Float32Array(settingsRef.current.notes.length);
    const blooms = createBlooms();
    let pace = govern(SMOOTH_MS);
    let frame = 0;
    let lastDraw = -Infinity;
    let last = performance.now();
    let amount = 0;
    let shown = false;
    const loop = (now) => {
      if (!renderer) {
        // Starting WebGL holds the page for 0.2 s or more on a slow phone: let the page itself show first.
        if (!isPagePainted) {
          isPagePainted = true;
          last = now;
          frame = requestAnimationFrame(loop);
          return;
        }
        renderer = createFxRenderer(canvas);
        if (!renderer) return; // no WebGL: the page stays without ribbons
      }
      frame = requestAnimationFrame(loop);
      if (now - lastDraw < pace.frameMs) return;
      if (!watched.isSeen()) { lastDraw = now; last = now; return; } // scrolled away: rest
      if (shown && !document.hidden) pace = govern(now - lastDraw);
      lastDraw = now;
      const s = settingsRef.current;
      const blend = 1 - Math.exp(-Math.max(0, now - last) / COLOR_BLEND_MS);
      blendToward(tint, s.tint, blend);
      blendToward(notes, s.notes, blend);
      tint[3] = s.drive?.current ?? 0.5;
      amount = fadeToward(amount, s.isMusicOn ? 1 : 0, now - last);
      last = now;
      const isVisible = amount > 0 && !renderer.isLost
        && renderer.draw(frameFor(watched.size(), s, now, {
          amount, tint, notes, maxSide: pace.maxSide,
          blooms: s.isReduced ? null : blooms.see(s.isMusicOn ? s.melody ?? null : null, now, tint[3]),
        }));
      if (!isVisible) amount = 0; // still being made, or lost: it fades in once it can draw
      s.onFrame?.(canvas, isVisible); // now: the browser empties the canvas once it is shown
      if (isVisible !== shown) {
        shown = isVisible;
        setDrawing(isVisible);
      }
    };
    // Phones take the GPU away from a page in the background: start again when it comes back.
    const onRestored = () => {
      renderer.dispose();
      renderer = createFxRenderer(canvas) ?? renderer;
    };
    canvas.addEventListener('webglcontextrestored', onRestored);
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      watched.stop();
      canvas.removeEventListener('webglcontextrestored', onRestored);
      renderer?.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className={`fx-canvas${isDrawing ? ' is-on' : ''}`} aria-hidden="true" />;
}
