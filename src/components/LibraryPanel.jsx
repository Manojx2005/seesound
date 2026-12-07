const MAX_LISTED = 8;
const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** The offline song library: add files, see and remove songs. Everything stays in this browser. */
export function LibraryPanel({ library }) {
  const { songs, adding, error, addFiles, removeSong } = library;
  const handleFiles = (event) => {
    const files = [...event.target.files];
    event.target.value = '';
    if (files.length) addFiles(files);
  };
  const hidden = songs.length - MAX_LISTED;
  return (
    <section className="library" aria-label="Your songs">
      <h2 className="list-title">Your songs (offline recognition)</h2>
      <p className="empty-note">
        Add songs (for example a band’s setlist before the gig) and SeeSound recognises them from the mic, offline.
        They’re fingerprinted and stored only in this browser. Name files “Artist - Title” to get lyrics and art.
      </p>
      <label className="btn ghost small file add-songs">
        Add songs…
        <input type="file" accept="audio/*" multiple onChange={handleFiles} />
      </label>
      {adding.length > 0 && <p className="empty-note" role="status">Adding {adding.map((a) => `“${a.title}”`).join(', ')}…</p>}
      {error && <p className="song-status is-error" role="alert">{error}</p>}
      {songs.length > 0 && (
        <ul className="library-list">
          {songs.slice(0, MAX_LISTED).map((song) => (
            <li key={song.id}>
              <span className="library-name">{song.artist ? `${song.artist} – ${song.title}` : song.title}</span>
              <small>{minutes(song.durationS)}</small>
              <button type="button" className="remove" onClick={() => removeSong(song.id)} aria-label={`Remove ${song.title}`}>×</button>
            </li>
          ))}
          {hidden > 0 && <li className="empty-note">and {hidden} more</li>}
        </ul>
      )}
    </section>
  );
}
