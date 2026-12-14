import { t, useLang } from '../ui/i18n/index.js';

const MAX_LISTED = 8;
const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** The offline song library: add files, see and remove songs. Everything stays in this browser. */
export function LibraryPanel({ library }) {
  useLang();
  const { songs, adding, error, addFiles, removeSong } = library;
  const handleFiles = (event) => {
    const files = [...event.target.files];
    event.target.value = '';
    if (files.length) addFiles(files);
  };
  const hidden = songs.length - MAX_LISTED;
  return (
    <section className="library" aria-label={t('library.title')}>
      <h2 className="list-title">{t('library.title')}</h2>
      <p className="empty-note">{t('library.note')}</p>
      <label className="btn ghost small file add-songs">
        {t('library.add')}
        <input type="file" accept="audio/*" multiple onChange={handleFiles} />
      </label>
      {adding.length > 0 && <p className="empty-note" role="status">
        {t('library.adding', { names: adding.map((a) => t('quote', { text: a.title })).join(', ') })}
      </p>}
      {error && <p className="song-status is-error" role="alert">{error}</p>}
      {songs.length > 0 && (
        <ul className="library-list">
          {songs.slice(0, MAX_LISTED).map((song) => (
            <li key={song.id}>
              <div>
                <span className="library-name">{song.artist ? `${song.artist} – ${song.title}` : song.title}</span>
                <small>{song.chartFailed ? t('progressions.libraryFailed')
                  : song.chordCount == null ? t('progressions.libraryUpgrade')
                    : song.chordCount === 0 ? t('progressions.libraryEmpty')
                      : t('progressions.librarySaved', { count: song.chordCount })}</small>
              </div>
              <small>{minutes(song.durationS)}</small>
              <button type="button" className="remove" onClick={() => removeSong(song.id)} aria-label={t('library.remove', { title: song.title })}>×</button>
            </li>
          ))}
          {hidden > 0 && <li className="empty-note">{t('library.more', { count: hidden })}</li>}
        </ul>
      )}
    </section>
  );
}
