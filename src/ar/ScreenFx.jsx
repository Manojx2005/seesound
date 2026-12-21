import { useEffect, useRef, useState } from 'react';
import { MASK, createFxRenderer } from './fxRenderer.js';
import { stageBottom } from './playerMask.js';
import { BOKEH, STREAKS, beatPulse, fadeToward, leakColors, shaderSettings } from './screenFx.js';

const FROZEN_TIME = 1.3; // with Reduce Motion the effects hold one still frame
const reducedMotionQuery = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;

/** True while the person asks for reduced motion; follows changes to the setting. */
export function useReducedMotion() {
  const [isReduced, setReduced] = useState(() => Boolean(reducedMotionQuery()?.matches));
  useEffect(() => {
    const query = reducedMotionQuery();
    if (!query?.addEventListener) return undefined;
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return isReduced;
}

/** What the effects cover: the whole view for a speaker or this device, else the detected players, else the stage above the crowd line. */
export function maskFor(target, boxes) {
  if (target === 'speaker' || target === 'device') return MASK.all;
  return boxes.length > 0 ? MASK.players : MASK.stage;
}

/**
 * Draws the camera picture through the effect in WebGL, only where the band is and only while music plays
 * (it fades in and out). Without WebGL, or with the effect off, the plain camera underneath shows instead.
 */
function FxCanvas({ videoRef, settings }) {
  const canvasRef = useRef(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [isDrawing, setDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const renderer = canvas ? createFxRenderer(canvas) : null;
    if (!renderer) return undefined;
    let frame = 0;
    let last = performance.now();
    let amount = 0;
    let shown = false;
    const loop = (now) => {
      const s = settingsRef.current;
      amount = fadeToward(amount, s.isMusicOn ? 1 : 0, now - last);
      last = now;
      const isVisible = amount > 0 && !renderer.isLost && renderer.draw(videoRef.current, {
        view: [canvas.clientWidth || 1, canvas.clientHeight || 1],
        dpr: globalThis.devicePixelRatio || 1,
        mirror: s.mirror,
        time: s.isReduced ? FROZEN_TIME : now / 1000,
        pulse: s.isReduced ? 0 : beatPulse(now, s.beatAt),
        amount,
        fx: s.fx,
        mask: s.mask,
        line: s.line,
        boxes: s.boxes,
      });
      if (isVisible !== shown) {
        shown = isVisible;
        setDrawing(isVisible);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      renderer.dispose();
    };
  }, [videoRef]);

  return <canvas ref={canvasRef} className={`fx-canvas${isDrawing ? ' is-on' : ''}`} aria-hidden="true" />;
}

/** Light leaks, lamp streaks and sparkles, kept above the stage's bottom edge so they come from the band, not the crowd. */
function FxOverlays({ effect, isMusicOn, bottom }) {
  const leaks = leakColors(effect);
  const hasSparkle = Boolean(leaks);
  return (
    <div className="fx-overlays" data-on={isMusicOn} aria-hidden="true" style={{ '--stage-bottom': `${(bottom * 100).toFixed(1)}%` }}>
      {leaks && (
        <>
          <span className="fx-leak is-a" style={{ '--c': leaks[0] }} />
          <span className="fx-leak is-b" style={{ '--c': leaks[1] }} />
        </>
      )}
      {hasSparkle && STREAKS.map((s, i) => (
        <span key={`s${i}`} className="fx-streak" style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, '--c': s.color, animationDelay: `${s.delay}s` }} />
      ))}
      {hasSparkle && BOKEH.map((b, i) => (
        <span key={`b${i}`} className="fx-bokeh" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.size}vmin`, height: `${b.size}vmin`, '--c': b.color, animationDelay: `${b.delay}s` }} />
      ))}
    </div>
  );
}

/**
 * The screen effects over the camera.
 * @param {{ videoRef: object, effect: string, target: 'band'|'speaker', isMusicOn: boolean, beat: object|null,
 *   isMirrored: boolean, hasCamera: boolean, crowdLine: number, boxes: number[][] }} props
 */
export function ScreenFx({ videoRef, effect, target, isMusicOn, beat, isMirrored, hasCamera, crowdLine, boxes }) {
  const isReduced = useReducedMotion();
  if (effect === 'off') return null;
  const mask = maskFor(target, boxes);
  const video = videoRef.current;
  const videoSize = video ? { width: video.videoWidth, height: video.videoHeight } : null;
  const view = { width: globalThis.innerWidth || 1, height: globalThis.innerHeight || 1 };
  const bottom = mask === MASK.all ? 1 : stageBottom(mask === MASK.players ? boxes : [], videoSize, view, crowdLine);
  const settings = {
    fx: shaderSettings(effect), mask, line: crowdLine, boxes, isMusicOn, isReduced,
    mirror: isMirrored, beatAt: Number.isFinite(beat?.flashAt) ? beat.flashAt : null,
  };
  return (
    <div className="screen-fx" data-effect={effect} data-mask={mask}>
      {hasCamera && <FxCanvas videoRef={videoRef} settings={settings} />}
      <FxOverlays effect={effect} isMusicOn={isMusicOn} bottom={bottom} />
    </div>
  );
}
