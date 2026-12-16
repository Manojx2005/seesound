import { useEffect, useRef, useState } from 'react';
import { harmonyColor } from '../harmony/colors.js';
import { shortName } from '../harmony/theory.js';
import { t } from '../ui/i18n/index.js';
import { keyLabel } from '../ui/i18n/terms.js';
import {
  NO_RIPPLES, beatClock, levelToIntensity, rippleShape, smoothToward, updateRipples,
} from './stageModel.js';

const RESTING_INTENSITY = 0.45; // with reduced motion the glow holds still at this strength

function usePrefersReducedMotion() {
  const query = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const [isReduced, setReduced] = useState(Boolean(query?.matches));
  useEffect(() => {
    if (!query) return undefined;
    const onChange = (event) => setReduced(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [query]);
  return isReduced;
}

function glow(ctx, x, y, radius, color, alpha) {
  if (!color || alpha <= 0 || radius <= 0) return;
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'transparent');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** One frame of the stage: key haze, chord glow (swells with loudness), beat ripples, beat clock. */
function drawStage(ctx, width, height, scene, now) {
  const cx = width / 2;
  const cy = height / 2;
  const R = Math.min(width, height) / 2;
  ctx.clearRect(0, 0, width, height);
  glow(ctx, cx, cy, R * 1.5, scene.keyColor, 0.22);
  glow(ctx, cx, cy, R * (0.42 + 0.5 * scene.intensity), scene.chordColor, 0.35 + 0.5 * scene.intensity);
  for (const ripple of scene.ripples) {
    const { radius, alpha } = rippleShape(ripple, now);
    ctx.globalAlpha = alpha * (0.4 + 0.6 * scene.intensity);
    ctx.strokeStyle = ripple.color;
    ctx.lineWidth = 2 + 10 * alpha;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * R * 0.92, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const dot of scene.clock) {
    const x = cx + Math.sin(dot.angle) * R * 0.9;
    const y = cy - Math.cos(dot.angle) * R * 0.9;
    ctx.globalAlpha = 1 - 0.75 * dot.age;
    ctx.fillStyle = dot.color;
    ctx.beginPath();
    ctx.arc(x, y, dot.age === 0 ? R * 0.045 : R * 0.028, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Sizes the canvas to its box at the screen's pixel density. */
function useCanvasSize(canvasRef) {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(entry.contentRect.width * ratio);
      canvas.height = Math.round(entry.contentRect.height * ratio);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [canvasRef]);
}

async function toggleShowMode(element) {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await element?.requestFullscreen();
  } catch {
    /* fullscreen can be refused (iframe, iOS Safari); the stage still works in the page */
  }
}

/**
 * The music as light: the key's colour as haze, the chord's colour glowing at the centre and swelling with
 * loudness, a ripple on every beat, and the last 16 beats round a clock. Drawn on a canvas, off React's renders.
 */
export function LiveStage({ harmony, level, isListening }) {
  const canvasRef = useRef(null);
  const latest = useRef({});
  const isReduced = usePrefersReducedMotion();
  const [isShowMode, setShowMode] = useState(false);
  const chord = harmony.changes.at(-1) ?? null;
  const key = harmony.key;
  latest.current = { harmony, level, isListening, isReduced };
  useCanvasSize(canvasRef);

  useEffect(() => {
    const onChange = () => setShowMode(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext?.('2d');
    if (!ctx) return undefined;
    let frame = 0;
    let intensity = 0;
    let ripples = NO_RIPPLES;
    let last = performance.now();
    const tick = (now) => {
      const { harmony: h, level: rms, isListening: on, isReduced: still } = latest.current;
      const target = on ? (still ? RESTING_INTENSITY : levelToIntensity(rms)) : 0;
      intensity = smoothToward(intensity, target, now - last);
      last = now;
      ripples = on && !still ? updateRipples(ripples, h.beats.at(-1), now) : NO_RIPPLES;
      const current = h.changes.at(-1);
      drawStage(ctx, canvas.width, canvas.height, {
        keyColor: on && h.key ? harmonyColor(h.key.tonic, h.key.mode) : null,
        chordColor: on && current ? harmonyColor(current.root, current.quality) : null,
        intensity,
        ripples: ripples.ripples,
        clock: on ? beatClock(h.beats) : [],
      }, now);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const chordText = isListening && chord ? shortName(chord, key ? { key } : null) : '';
  const keyText = isListening && key?.label ? t('stage.inKey', { key: keyLabel(key.label) }) : ' ';
  return (
    <div className="live-stage" style={{ '--chord': chord && isListening ? harmonyColor(chord.root, chord.quality) : 'var(--ink)' }}>
      <canvas ref={canvasRef} className="live-stage-canvas" aria-hidden="true" />
      <div className="live-stage-chord" aria-live="off">
        {isListening
          ? <><span className="live-stage-name">{chordText}</span><span className="live-stage-key">{keyText}</span></>
          : <span className="live-stage-idle">{t('stage.idle')}</span>}
      </div>
      <button type="button" className="live-stage-show" aria-pressed={isShowMode}
        onClick={(event) => toggleShowMode(event.currentTarget.closest('[data-show-mode]'))}>
        {isShowMode ? t('stage.exitShow') : t('stage.show')}
      </button>
    </div>
  );
}
