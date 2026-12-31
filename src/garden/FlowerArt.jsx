import { useEffect, useRef, useState } from 'react';
import { canWait, whenNear } from '../ui/whenNear.js';
import { paintFlower, paintWhenReady } from './flowerPainter.js';

const MAX_TRIES = 600; // frames to wait for the shader

/** One finished flower, painted once. `side` in CSS pixels. isLazy: one of many, painted when it comes near the screen. */
export function FlowerArt({ flower, side, isLazy = false }) {
  const ref = useRef(null);
  const [isWaiting, setWaiting] = useState(() => isLazy && canWait());
  useEffect(() => {
    const canvas = ref.current;
    const paint = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return 'none';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return paintFlower(ctx, flower, canvas.width);
    };
    if (isLazy) {
      let tries = 0;
      return whenNear(canvas, () => {
        const result = paint();
        tries += 1;
        if (result === 'wait' && tries < MAX_TRIES) return 'wait';
        setWaiting(false);
        return result === 'wait' ? 'none' : result;
      }, canvas.closest('.garden-bed'));
    }
    let isWanted = true;
    paintWhenReady(paint, () => isWanted);
    return () => { isWanted = false; };
  }, [flower, side, isLazy]);
  const pixels = Math.round(side * Math.min(2, globalThis.devicePixelRatio || 1));
  return <canvas ref={ref} className={`flower-art${isWaiting ? ' is-waiting' : ''}`} width={pixels} height={pixels} aria-hidden="true" />;
}
