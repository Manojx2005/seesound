import { useEffect, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { TimeSlider } from '../ui/TimeSlider.jsx';
import { t, useLang } from '../ui/i18n/index.js';

const SHOWN_EVERY_MS = 200;
const readPlayer = (player) => ({ time: player.currentTime, isPaused: player.paused });

/** Play, pause and move through a saved song's chords. They run in silence, so the learner supplies the sound. */
export function SavedSongBar({ song, player, onClose }) {
  useLang();
  const [{ time, isPaused }, setShown] = useState(() => readPlayer(player));
  useEffect(() => {
    const timer = setInterval(() => setShown(readPlayer(player)), SHOWN_EVERY_MS);
    return () => { clearInterval(timer); player.pause(); };
  }, [player]);

  const toggle = async () => {
    if (player.paused) await player.play();
    else player.pause();
    setShown(readPlayer(player));
  };
  const seek = (seconds) => {
    player.currentTime = seconds;
    setShown(readPlayer(player));
  };
  return (
    <section className="dock saved-song" aria-label={t('saved.label', { title: song.title })}>
      <button type="button" className="listen-button" aria-label={t(isPaused ? 'saved.play' : 'saved.pause')} onClick={toggle}>
        <span className="listen-disc"><Icon name={isPaused ? 'play' : 'pause'} /></span>
      </button>
      <b className="saved-song-name">{song.title}</b>
      <TimeSlider time={time} duration={player.duration} label={t('saved.position')} onSeek={seek} />
      <button type="button" className="icon-button" aria-label={t('saved.close')} onClick={onClose}><Icon name="close" /></button>
    </section>
  );
}
