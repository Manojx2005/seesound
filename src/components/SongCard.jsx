import { useEffect, useState } from 'react';
import { lineIndexAt } from '../song/lyrics.js';
import { songPosition } from '../song/schedule.js';

const LYRIC_TICK_MS = 250;
const ART_SIZE = 96;

/** Album art, title and artist of the identified song. */
export function SongCard({ match }) {
  const { song, genre } = match;
  const details = [song.artist, song.album].filter(Boolean).join(' · ');
  return (
    <div className="song-card">
      {song.artwork
        ? <img className="song-art" src={song.artwork} alt={`Album art for ${song.album ?? song.title}`} width={ART_SIZE} height={ART_SIZE} />
        : <div className="song-art song-art-empty" aria-hidden="true" />}
      <div className="song-text">
        <p className="song-title">{song.title}</p>
        <p className="song-meta">{details}</p>
        <p className="song-tags">
          {genre && <span className="chip">{genre.label}</span>}
          {song.link && <a href={song.link} target="_blank" rel="noopener noreferrer">Open song</a>}
          {match.source && <span className="song-source">via {match.source}</span>}
        </p>
      </div>
    </div>
  );
}

/** The current lyric line (and its neighbours), following the song's position. */
export function Lyrics({ match, lyrics, color }) {
  const [now, setNow] = useState(() => Date.now());
  const synced = lyrics?.synced ?? [];

  useEffect(() => {
    if (synced.length === 0) return undefined;
    const timer = setInterval(() => setNow(Date.now()), LYRIC_TICK_MS);
    return () => clearInterval(timer);
  }, [synced.length]);

  if (!lyrics) return null;
  if (lyrics.instrumental) return <p className="lyrics-note">Instrumental: no lyrics.</p>;
  const position = songPosition(match, now);
  if (synced.length === 0 || position == null) {
    const untimed = lyrics.plain.length ? lyrics.plain : synced.filter((l) => l.text);
    if (untimed.length === 0) return null;
    const note = synced.length === 0
      ? 'These lyrics aren’t timed, so they can’t follow along.'
      : 'This song was found without its position, so the lyrics can’t follow along.';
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

const STATUS_TEXT = {
  idle: 'Turn this on, or press "Identify now" while music plays.',
  identifying: 'Identifying…',
  candidate: 'Possible match. Double-checking in a few seconds…',
  match: 'Song found and confirmed.',
  'no-match': 'No match yet. Trying again soon.',
};

/** Opt-in switch, manual button and status for online song identification. */
export function SongControls({ songId, isListening }) {
  const { enabled, setEnabled, identifyNow, status, error, candidate, online } = songId;
  const service = online?.provider ?? 'an online recognition service';
  const clipSeconds = online?.clipSeconds ?? 12;
  const candidateText = status === 'candidate' && candidate ? `Possible match: “${candidate.song.title}” by ${candidate.song.artist}. Double-checking…` : null;
  const statusText = error?.message ?? candidateText ?? STATUS_TEXT[status] ?? '';
  return (
    <section className="song-controls" aria-label="Song identification">
      <h2 className="list-title">Song identification</h2>
      <label className="toggle">
        <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
        <span>Identify songs online</span>
      </label>
      <p className="empty-note">Songs in your library and audio files (AcoustID) are recognised without this. Switching it on also sends {clipSeconds} s of mic audio to {service} (free tier) a couple of times per song. Lyrics come from LRCLIB, album art from Apple Music.</p>
      <div className="song-row">
        <button className="btn ghost small" type="button" onClick={identifyNow} disabled={!isListening || status === 'identifying'}>Identify now</button>
        <p className={`song-status${error ? ' is-error' : ''}`} role="status">{statusText}</p>
      </div>
    </section>
  );
}
