import { useEffect, useState } from 'react';
import { lineIndexAt } from '../song/lyrics.js';
import { songPosition } from '../song/schedule.js';
import { Artwork } from '../ui/Artwork.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { t, useLang } from '../ui/i18n/index.js';

const LYRIC_TICK_MS = 250;
const ART_SIZE = 96;

/** Genre, link and which source recognised the song. */
function SongTags({ match }) {
  const { song, genre, source } = match;
  return (
    <p className="song-tags">
      {genre && <span className="chip">{genre.label}</span>}
      {song.link && <a href={song.link} target="_blank" rel="noopener noreferrer">{t('song.open')}</a>}
      {source && <span className="song-source">{t('song.via', { source })}</span>}
    </p>
  );
}

/** The line being sung, under the chord on the stage; nothing when the words or the position are not known. */
export function LyricLine({ match, lyrics }) {
  const [now, setNow] = useState(() => Date.now());
  const synced = lyrics?.synced ?? [];
  useEffect(() => {
    if (synced.length === 0) return undefined;
    const timer = setInterval(() => setNow(Date.now()), LYRIC_TICK_MS);
    return () => clearInterval(timer);
  }, [synced.length]);
  const position = songPosition(match, now);
  if (synced.length === 0 || position == null) return null;
  return <p className="stage-lyric" aria-live="polite">{synced[lineIndexAt(synced, position)]?.text || '♪'}</p>;
}

/** Opt-in switch, manual button and status for online song identification. */
export function SongControls({ songId, isListening }) {
  useLang();
  const { enabled, setEnabled, identifyNow, status, error, candidate, online } = songId;
  const service = online?.provider ?? t('song.service');
  const clipSeconds = online?.clipSeconds ?? 12;
  const candidateText = status === 'candidate' && candidate
    ? t('song.candidate', { title: t('quote', { text: candidate.song.title }), artist: candidate.song.artist })
    : null;
  const statusKey = `songStatus.${status}`;
  const statusText = error?.message ?? candidateText ?? (t(statusKey) === statusKey ? '' : t(statusKey));
  return (
    <section className="song-controls" aria-label={t('song.title')}>
      <label className="switch-row">
        <span>{t('song.toggle')}</span>
        <input type="checkbox" role="switch" aria-label={t('song.toggle')} checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
      </label>
      <div className="song-row">
        <button className="pill" type="button" onClick={identifyNow} disabled={!isListening || status === 'identifying'}>{t('song.identifyNow')}</button>
        <p className={`song-status${error ? ' is-error' : ''}`} role="status">{statusText}</p>
      </div>
      <details className="fold">
        <summary>{t('song.sent')}</summary>
        <p>{t('song.note', { seconds: clipSeconds, service })}</p>
        <p>{t('library.note')}</p>
      </details>
      {status === 'candidate' && candidate?.chordCheck?.chordsMismatch && <p className="song-status" role="status">{t('progressions.mismatch')}</p>}
      {songId.progressionError && <p className="song-status" role="status">{t('progressions.error')}</p>}
    </section>
  );
}

/** The song playing now, as the large tile of the library. stripe: its colours when it is one of the listener's own. */
export function NowPlaying({ match, stripe = null, onLearn }) {
  useLang();
  const { song } = match;
  return (
    <section className="now-playing" style={stripe ? { backgroundImage: stripe } : undefined}>
      {!stripe && song.artwork && <Artwork className="now-playing-art" src={song.artwork} size={ART_SIZE} />}
      <div>
        <p>{t('song.nowPlaying')}</p>
        <h2>{song.title}</h2>
        <p>{song.artist}</p>
        <SongTags match={match} />
      </div>
      <button type="button" className="pill" onClick={onLearn}>{t('song.learn')}</button>
    </section>
  );
}

/** Finding a song's name online: off until asked for, and what it sends. */
export function SongNameSheet({ songId, isListening, onClose }) {
  return <Sheet title={t('song.title')} className="is-narrow" onClose={onClose}><SongControls songId={songId} isListening={isListening} /></Sheet>;
}
