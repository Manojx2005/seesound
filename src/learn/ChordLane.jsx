import { memo, useEffect, useState } from 'react';
import { chordColor } from '../harmony/colors.js';
import { chordStyle } from '../harmony/ink.js';
import { shortName } from '../harmony/theory.js';
import { usePalette } from '../hooks/usePalette.js';
import { t, useLang } from '../ui/i18n/index.js';

const LIVE_BLOCKS = 7; // past chords shown before the predicted one
const SHOWN_EVERY_MS = 120; // the cards' countdown updates this often; the lane itself moves every frame

/**
 * The play position of an <audio> element. The lane's CSS variable --t moves every frame (no re-render);
 * the returned time updates a few times a second for text.
 */
export function usePlayhead(player, trackRef) {
  const [time, setTime] = useState(() => player?.currentTime ?? 0);
  useEffect(() => {
    if (!player) return undefined;
    let frame;
    let shownAt = -Infinity;
    const loop = (now) => {
      const current = player.currentTime;
      trackRef.current?.style.setProperty('--t', current.toFixed(3));
      if (now - shownAt >= SHOWN_EVERY_MS) {
        shownAt = now;
        setTime(current);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [player, trackRef]);
  return time;
}

/** A file's chords as colour blocks sliding toward the "now" line, sized by how long each lasts. */
export const FileLane = memo(function FileLane({ segments, trackRef, currentIndex }) {
  useLang();
  usePalette();
  return (
    <div className="chord-lane" role="img" aria-label={t('learn.lane')}>
      <div className="chord-lane-track" ref={trackRef}>
        {segments.map((segment, i) => (
          <span
            key={`${segment.start}-${segment.root}-${segment.quality}`}
            className={`lane-block${i < currentIndex ? ' is-past' : ''}${i === currentIndex ? ' is-now' : ''}`}
            style={{ ...chordStyle(chordColor(segment)), '--start': segment.start, '--length': segment.end - segment.start }}
          >
            {shortName(segment)}
          </span>
        ))}
      </div>
      <span className="chord-lane-now" aria-hidden="true" />
    </div>
  );
});

/** Live: the chords heard so far, then the predicted one as an outline. Fixed slots, newest on the right. */
export function LiveLane({ changes, next }) {
  const past = changes.slice(-LIVE_BLOCKS);
  const slots = [...new Array(LIVE_BLOCKS - past.length).fill(null), ...past];
  return (
    <ol className="chord-lane is-live" aria-label={t('learn.lane')}>
      {slots.map((change, i) => (
        <li key={i} className={`lane-slot${change && i === slots.length - 1 ? ' is-now' : ''}`} style={chordStyle(chordColor(change))}>
          {change ? shortName(change) : ''}
        </li>
      ))}
      <li className={`lane-slot is-next${next ? '' : ' is-empty'}`} style={chordStyle(chordColor(next))}>
        {next ? `${shortName(next)}?` : ''}
      </li>
    </ol>
  );
}
