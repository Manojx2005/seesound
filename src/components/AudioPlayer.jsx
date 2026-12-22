import { useEffect, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { TimeSlider } from '../ui/TimeSlider.jsx';
import { t, useLang } from '../ui/i18n/index.js';

const EVENTS = ['timeupdate', 'seeked', 'play', 'pause', 'ended', 'durationchange'];
const read = ({ currentTime, duration, paused }) => ({ time: currentTime, duration, isPaused: paused });

/** What the <audio> element is doing, following its own events. */
function usePlayback(element) {
  const [playback, setPlayback] = useState(() => read(element));
  useEffect(() => {
    const sync = () => setPlayback(read(element));
    sync();
    for (const name of EVENTS) element.addEventListener(name, sync);
    return () => { for (const name of EVENTS) element.removeEventListener(name, sync); };
  }, [element]);
  return playback;
}

/** Controls for the file being played: play, move through it, and turn its sound off. onMute(isMuted) or null. */
export function AudioPlayer({ element, onMute = null }) {
  useLang();
  const { time, duration, isPaused } = usePlayback(element);
  const [isMuted, setMuted] = useState(false);
  const togglePlay = () => {
    if (element.paused) element.play().catch(() => { /* the browser refused: the button still says play */ });
    else element.pause();
  };
  const toggleMute = () => { onMute(!isMuted); setMuted(!isMuted); };
  return (
    <div className="player" role="group" aria-label={t('player.label')}>
      <button type="button" className="icon-button" aria-label={t(isPaused ? 'player.play' : 'player.pause')} onClick={togglePlay}>
        <Icon name={isPaused ? 'play' : 'pause'} size={18} />
      </button>
      <TimeSlider time={time} duration={duration} label={t('player.position')} onSeek={(seconds) => { element.currentTime = seconds; }} />
      {onMute && (
        <button type="button" className="icon-button" aria-pressed={isMuted} aria-label={t('player.mute')} onClick={toggleMute}>
          <Icon name={isMuted ? 'muted' : 'volume'} size={18} />
        </button>
      )}
    </div>
  );
}
