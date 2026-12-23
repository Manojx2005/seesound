import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion.js';
import { beatPulse, fadeToward } from '../screenFx.js';
import { watchSize } from '../watchSize.js';
import { createSharpness } from './sharpness.js';
import { createVisionRenderer } from './visionRenderer.js';

const FROZEN_TIME = 1.3; // with Reduce Motion nothing drifts…
const CALM_BEATS = 4; // …and the flower and the land move on once a bar
const GLIDE_MS = 180; // to a newly tapped spot
// The longest side drawn, at first and at most. Bloom is the cheapest; every pixel of World has to find its hill.
const SIZES = Object.freeze({ bloom: { start: 1440, top: 2880 }, door: { start: 1280, top: 2560 }, world: { start: 1280, top: 2560 } });
/** Where a look opens before anyone has pressed: above a face held upright, clear of the buttons on a phone on its side. */
const firstSpot = ([width, height]) => (width > height ? [0.42, 0.5] : [0.5, 0.27]);

/** Draws the chosen look while `isOn` (spot: where it was opened, 0–1, or null); it fades in and out, and holds still while the music only pauses. */
export function VisionCanvas({ look, growth, shape, spot, isOn, isPlaying, beatAt, isFlashOn, onFrame = null }) {
  const canvasRef = useRef(null);
  const isReduced = useReducedMotion();
  const latest = useRef(null);
  latest.current = { look, growth, shape, spot, isOn, isPlaying, beatAt, isFlashOn, onFrame, isReduced };
  const [isDrawing, setDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    let renderer = createVisionRenderer(canvas);
    if (!renderer) return undefined;
    const watched = watchSize(canvas);
    const screen = Math.max(globalThis.screen?.width ?? 0, globalThis.screen?.height ?? 0, 400) * (globalThis.devicePixelRatio || 1);
    const paces = Object.fromEntries(Object.entries(SIZES).map(([name, sizes]) => [name, createSharpness({ ...sizes, screen })])); // each look keeps the size it found
    const at = [0.5, 0.5];
    let pace = paces[latest.current.look]?.(0) ?? { maxSide: 1280, frameMs: 15 };
    let frame = 0;
    let last = performance.now();
    let amount = 0;
    let shown = null; // the look on screen
    let wasVisible = false;
    const loop = (now) => {
      frame = requestAnimationFrame(loop);
      if (now - last < pace.frameMs) return;
      const elapsed = now - last;
      if (wasVisible && !document.hidden) pace = paces[shown](elapsed);
      last = now;
      const s = latest.current;
      const count = s.growth.step(now, s.isPlaying);
      if (shown !== s.look) {
        shown = s.look;
        amount = 0;
        pace = paces[shown](0);
      }
      const glide = 1 - Math.exp(-elapsed / GLIDE_MS);
      const view = watched.size();
      (s.spot ?? firstSpot(view)).forEach((v, i) => { at[i] = s.isReduced || amount === 0 ? v : at[i] + (v - at[i]) * glide; });
      const next = fadeToward(amount, s.isOn ? 1 : 0, elapsed);
      const isVisible = next > 0 && renderer.draw(s.look, {
        view, dpr: Math.min(globalThis.devicePixelRatio || 1, pace.maxSide / Math.max(...view)), spot: at,
        time: s.isReduced ? FROZEN_TIME : now / 1000,
        beat: s.isReduced ? Math.floor(count / CALM_BEATS) * CALM_BEATS + 0.55 : count,
        pulse: s.isReduced || !s.isFlashOn ? 0 : beatPulse(now, s.beatAt),
        isFlashOn: s.isFlashOn && !s.isReduced, amount: next, growth: s.growth, shape: s.shape,
      });
      if (isVisible || !s.isOn) amount = next; // a look still being made fades in once it can draw
      s.onFrame?.(canvas, isVisible); // now: the browser empties the canvas once it is shown
      if (isVisible !== wasVisible) {
        wasVisible = isVisible;
        setDrawing(isVisible);
      }
    };
    // Phones take the GPU away from a page in the background: start again when it comes back.
    const onRestored = () => {
      renderer.dispose();
      renderer = createVisionRenderer(canvas) ?? renderer;
    };
    canvas.addEventListener('webglcontextrestored', onRestored);
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      watched.stop();
      canvas.removeEventListener('webglcontextrestored', onRestored);
      renderer.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className={`fx-canvas${isDrawing ? ' is-on' : ''}`} data-look={look} aria-hidden="true" />;
}
