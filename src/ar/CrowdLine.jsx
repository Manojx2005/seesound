import { useRef } from 'react';
import { t } from '../ui/i18n/index.js';
import { CROWD_LINE_RANGE, clampCrowdLine } from './screenFx.js';

const KEY_STEP = 0.02;
const KEY_MOVES = Object.freeze({ ArrowUp: -KEY_STEP, ArrowDown: KEY_STEP, PageUp: -0.1, PageDown: 0.1 });

/**
 * The line between the stage and the crowd: effects stay above it. Drag it, or focus it and use the arrow keys.
 * @param {{ value: number, onChange: (value: number) => void }} props value: 0 = top of the view, 1 = bottom
 */
export function CrowdLine({ value, onChange }) {
  const dragRef = useRef(null);
  const percent = Math.round(value * 100);

  const moveTo = (clientY) => {
    const height = globalThis.innerHeight || 1;
    onChange(clampCrowdLine(clientY / height));
  };
  const handlePointerDown = (event) => {
    dragRef.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    moveTo(event.clientY);
  };
  const handlePointerMove = (event) => {
    if (dragRef.current === event.pointerId) moveTo(event.clientY);
  };
  const handlePointerUp = () => { dragRef.current = null; };
  const handleKeyDown = (event) => {
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      onChange(CROWD_LINE_RANGE[event.key === 'Home' ? 0 : 1]);
      return;
    }
    const move = KEY_MOVES[event.key];
    if (move === undefined) return;
    event.preventDefault();
    onChange(clampCrowdLine(value + move));
  };

  return (
    <div className="crowd-line" style={{ top: `${value * 100}%` }}>
      <span
        className="crowd-line-handle"
        role="slider"
        tabIndex={0}
        aria-label={t('ar.fx.crowdLine')}
        aria-orientation="vertical"
        aria-valuemin={Math.round(CROWD_LINE_RANGE[0] * 100)}
        aria-valuemax={Math.round(CROWD_LINE_RANGE[1] * 100)}
        aria-valuenow={percent}
        aria-valuetext={t('ar.fx.crowdLineValue', { percent: 100 - percent })}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
      >
        {t('ar.fx.crowdBelow')}
      </span>
    </div>
  );
}
