// Finished flowers as still pictures. One hidden WebGL canvas draws them all, so a garden of any size needs one.
import { createVisionRenderer } from '../ar/vision/visionRenderer.js';

const STILL_TIME = 1.3;
let shared = null;

function painter() {
  if (!shared || shared.renderer?.isLost) {
    const canvas = document.createElement('canvas');
    shared = { canvas, renderer: createVisionRenderer(canvas) };
  }
  return shared;
}

/** Draws the flower on a square of `side` pixels at (x, y), in one go: WebGL empties its canvas afterwards. 'done' | 'wait' | 'none' */
export function paintFlower(ctx, flower, side, x = 0, y = 0) {
  const { canvas, renderer } = painter();
  if (!renderer) return 'none';
  const isDrawn = renderer.draw('bloom', {
    view: [side, side], dpr: 1, spot: [0.5, 0.5], time: STILL_TIME, beat: 0, pulse: 0, isFlashOn: false, amount: 1, growth: null,
    shape: flower, still: flower,
  });
  if (!isDrawn) return 'wait';
  ctx.drawImage(canvas, x, y, side, side);
  return 'done';
}

const nextFrame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });

/** Paints as soon as the shader is ready. Resolves false when this browser cannot, or `isWanted` says stop. */
export async function paintWhenReady(paint, isWanted = () => true, tries = 600) {
  for (let i = 0; i < tries && isWanted(); i += 1) {
    const result = paint();
    if (result !== 'wait') return result === 'done';
    await nextFrame();
  }
  return false;
}
