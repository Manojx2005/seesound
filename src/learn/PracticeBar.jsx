import { useEffect, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { t } from '../ui/i18n/index.js';
import { SPEEDS, loopJump, loopRegion } from './practice.js';

/** Keeps playback inside the loop: checks every frame and jumps back to the start after the end. */
function useLoop(player, region) {
  useEffect(() => {
    if (!player || !region) return undefined;
    let frame = 0;
    const check = () => {
      const jump = loopJump(player.currentTime, region);
      if (jump !== null) player.currentTime = jump;
      frame = requestAnimationFrame(check);
    };
    frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [player, region]);
}

/** Applies the speed, keeping the pitch, and puts normal speed back when the bar goes away. */
function useSpeed(player, speed) {
  useEffect(() => {
    if (!player) return undefined;
    player.preservesPitch = true;
    player.playbackRate = speed;
    return () => { player.playbackRate = 1; };
  }, [player, speed]);
}

/** Slow the song down and loop the phrase you are on. Works on a charted audio file; without one (player null) it waits, disabled. */
export function PracticeBar({ player, segments, currentIndex }) {
  const [speed, setSpeed] = useState(1);
  const [region, setRegion] = useState(null);
  useSpeed(player, speed);
  useLoop(player, region);

  const toggleLoop = () => {
    if (region) { setRegion(null); return; }
    const next = loopRegion(segments, currentIndex);
    if (!next) return;
    setRegion(next);
    if (player.paused) player.play().catch(() => { /* the user can press play */ });
  };

  return (
    <div className="practice-bar" role="group" aria-label={t('learn.practice')}>
      <div className="segmented" role="radiogroup" aria-label={t('learn.speed')}>
        {SPEEDS.map((value) => (
          <button key={value} type="button" role="radio" aria-checked={speed === value} disabled={!player} onClick={() => setSpeed(value)}>
            {Math.round(value * 100)}%
          </button>
        ))}
      </div>
      <button type="button" className="pill is-quiet practice-loop" title={t('learn.loopNote')} aria-pressed={Boolean(region)}
        disabled={!player || (!region && currentIndex < 0)} onClick={toggleLoop}>
        <Icon name="loop" />{t('learn.loop')}
      </button>
    </div>
  );
}
