import { useEffect, useState } from 'react';
import { lineIndexAt } from '../song/lyrics.js';
import { songPosition } from '../song/schedule.js';
import { t, useLang } from '../ui/i18n/index.js';

const LYRIC_TICK_MS = 250;
const ART_SIZE = 96;

/** Album art, title and artist of the identified song. */
export function SongCard({ match }) {
  useLang();
  const { song, genre } = match;
  const details = [song.artist, song.album].filter(Boolean).join(' · ');
  return (
    <div className="song-card">
      {song.artwork
        ? <img className="song-art" src={song.artwork} alt={t('song.art', { name: song.album ?? song.title })} width={ART_SIZE} height={ART_SIZE} />
        : <div className="song-art song-art-empty" aria-hidden="true" />}
      <div className="song-text">
        <p className="song-title">{song.title}</p>
        <p className="song-meta">{details}</p>
        <p className="song-tags">
          {genre && <span className="chip">{genre.label}</span>}
          {song.link && <a href={song.link} target="_blank" rel="noopener noreferrer">{t('song.open')}</a>}
          {match.source && <span className="song-source">{t('song.via', { source: match.source })}</span>}
        </p>
      </div>
    </div>
  );
}

/** The current lyric line (and its neighbours), following the song's position. */
export function Lyrics({ match, lyrics, color }) {
  useLang();
  const [now, setNow] = useState(() => Date.now());
  const synced = lyrics?.synced ?? [];

  useEffect(() => {
    if (synced.length === 0) return undefined;
    const timer = setInterval(() => setNow(Date.now()), LYRIC_TICK_MS);
    return () => clearInterval(timer);
  }, [synced.length]);

  if (!lyrics) return null;
  if (lyrics.instrumental) return <p className="lyrics-note">{t('lyrics.instrumental')}</p>;
  const position = songPosition(match, now);
  if (synced.length === 0 || position == null) {
    const untimed = lyrics.plain.length ? lyrics.plain : synced.filter((l) => l.text);
    if (untimed.length === 0) return null;
    const note = synced.length === 0 ? t('lyrics.untimed') : t('lyrics.noPosition');
    return (
      <div className="lyrics">
        <p className="lyrics-note">{note}</p>
        <p className="lyric">{untimed[0].text}</p>
      </div>
    );
  }
  const index = position == null ? -1 : lineIndexAt(synced, position);
  const line = (i) => (i >= 0 && i < synced.length ? synced[i].text || '♪' : '');
  return (
    <div className="lyrics" aria-live="polite">
      <p className="lyric lyric-side">{line(index - 1)}</p>
      <p className="lyric lyric-now" style={{ color: color ?? 'var(--ink)' }}>{index === -1 ? '♪' : line(index)}</p>
      <p className="lyric lyric-side">{line(index + 1)}</p>
    </div>
  );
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
      <h2 className="list-title">{t('song.title')}</h2>
      <label className="toggle">
        <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
        <span>{t('song.toggle')}</span>
      </label>
      <p className="empty-note">{t('song.note', { seconds: clipSeconds, service })}</p>
      <div className="song-row">
        <button className="btn ghost small" type="button" onClick={identifyNow} disabled={!isListening || status === 'identifying'}>{t('song.identifyNow')}</button>
        <p className={`song-status${error ? ' is-error' : ''}`} role="status">{statusText}</p>
      </div>
      {status === 'candidate' && candidate?.chordCheck?.chordsMismatch && <p className="song-status" role="status">{t('progressions.mismatch')}</p>}
      {songId.progressionError && <p className="song-status" role="status">{t('progressions.error')}</p>}
    </section>
  );
}
