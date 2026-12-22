import { useEffect, useRef } from 'react';
import { paintFlower, paintWhenReady } from './flowerPainter.js';

/** One finished flower, painted once. `side` in CSS pixels. */
export function FlowerArt({ flower, side }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    let isWanted = true;
    paintWhenReady(() => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return paintFlower(ctx, flower, canvas.width);
    }, () => isWanted);
    return () => { isWanted = false; };
  }, [flower, side]);
  const pixels = Math.round(side * Math.min(2, globalThis.devicePixelRatio || 1));
  return <canvas ref={ref} className="flower-art" width={pixels} height={pixels} aria-hidden="true" />;
}
