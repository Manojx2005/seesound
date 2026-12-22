import { useEffect, useRef, useState } from 'react';
import { createFxRenderer } from './fxRenderer.js';
import { isTouchDevice } from './phoneAddress.js';
import { beatPulse, beatWave, fadeToward } from './screenFx.js';

const FROZEN_TIME = 1.3; // with Reduce Motion the effects hold one still frame
const FRAME_MS = 32; // 30 fps, like the camera
const COLOR_BLEND_MS = 200;
const MIN_SIDE = 400; // enough under a moving camera picture; still pages ask for more

/** Moves each value of `current` toward `target` in place (the arrays are reused every frame). */
function blendToward(current, target, blend) {
  for (let i = 0; i < target.length; i += 1) current[i] += (target[i] - current[i]) * blend;
}

/** The pixel budget: backs off under sustained load, down to minSide, and climbs again when frames come easily. */
function createSizeGovernor(isPhone, minSide = MIN_SIDE) {
  const ceiling = isPhone ? 704 : 960;
  let maxSide = Math.max(minSide, isPhone ? 560 : 800);
  let slow = 0;
  let fast = 0;
  return (elapsed) => {
    slow = elapsed > 50 ? slow + 1 : Math.max(0, slow - 1);
    fast = elapsed < 39 ? fast + 1 : 0;
    if (slow >= 4 || fast >= 120) {
      maxSide = Math.max(minSide, Math.min(ceiling, maxSide + (slow >= 4 ? -160 : 160)));
      slow = 0;
      fast = 0;
    }
    return maxSide;
  };
}

/** What the renderer needs for one frame, from the latest settings. */
function frameFor(canvas, s, now, { amount, tint, notes, maxSide }) {
  const view = [canvas.clientWidth || 1, canvas.clientHeight || 1];
  return {
    view,
    dpr: Math.min(globalThis.devicePixelRatio || 1, maxSide / Math.max(...view)),
    mirror: s.mirror,
    time: s.isReduced ? FROZEN_TIME : now / 1000,
    pulse: s.isReduced ? 0 : beatPulse(now, s.beatAt),
    wave: s.isReduced || !s.isRippleOn ? 1 : beatWave(now, s.beatAt),
    amount, tint, notes,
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
    const renderer = canvas ? createFxRenderer(canvas) : null;
    if (!renderer) return undefined;
    const isPhone = isTouchDevice();
    const nextMaxSide = createSizeGovernor(isPhone, settingsRef.current.minSide);
    const tint = new Float32Array(4);
    const notes = new Float32Array(settingsRef.current.notes.length);
    let maxSide = nextMaxSide(FRAME_MS);
    let frame = 0;
    let lastDraw = -Infinity;
    let last = performance.now();
    let amount = 0;
    let shown = false;
    const loop = (now) => {
      frame = requestAnimationFrame(loop);
      if (now - lastDraw < FRAME_MS) return;
      if (shown) maxSide = nextMaxSide(now - lastDraw);
      lastDraw = now;
      const s = settingsRef.current;
      const blend = 1 - Math.exp(-Math.max(0, now - last) / COLOR_BLEND_MS);
      blendToward(tint, s.tint, blend);
      blendToward(notes, s.notes, blend);
      tint[3] = s.drive?.current ?? 0.5;
      amount = fadeToward(amount, s.isMusicOn ? 1 : 0, now - last);
      last = now;
      const isVisible = amount > 0 && !renderer.isLost
        && renderer.draw(frameFor(canvas, s, now, { amount, tint, notes, maxSide }));
      s.onFrame?.(canvas, isVisible); // now: the browser empties the canvas once it is shown
      if (isVisible !== shown) {
        shown = isVisible;
        setDrawing(isVisible);
      }
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      renderer.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className={`fx-canvas${isDrawing ? ' is-on' : ''}`} aria-hidden="true" />;
}
