import { Range } from './Range.jsx';

/** Seconds as minutes and seconds: 65 → 1:05. */
export const clock = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '–:––');

/** Where a song is, and a way to move through it. onSeek(seconds). */
export function TimeSlider({ time, duration, label, onSeek }) {
  const isKnown = Number.isFinite(duration) && duration > 0;
  return (
    <div className="time-slider">
      <span>{clock(time)}</span>
      <Range value={time} max={isKnown ? duration : 0} step="0.1" disabled={!isKnown} aria-label={label} aria-valuetext={clock(time)}
        onChange={(event) => onSeek(Number(event.target.value))} />
      <span>{clock(duration)}</span>
    </div>
  );
}
