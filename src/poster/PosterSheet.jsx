import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Sheet } from '../ui/Sheet.jsx';
import { t } from '../ui/i18n/index.js';
import { canShareFile, saveFile, shareFile } from '../ui/shareFile.js';
import { POSTER, POSTER_STYLES, drawCover } from './drawArt.js';
import { drawPoster, loadPosterFonts, posterFile } from './drawPoster.js';
import { posterSong } from './posterSong.js';

const COVER_PX = 400;
const probe = () => new File([''], 'a.png', { type: 'image/png' });

/** The middle of a song's poster, as its cover. */
export function CoverArt({ song, style, label = null }) {
  const ref = useRef(null);
  useLayoutEffect(() => { drawCover(ref.current, style, posterSong(song)); }, [song, style]);
  return <canvas ref={ref} className="cover" width={COVER_PX} height={COVER_PX} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} />;
}

/** The name printed on the poster. Most songs heard by the microphone have none yet. */
function SongName({ song, onRename }) {
  return (
    <label className="poster-name">
      <span>{t('poster.name')}</span>
      <input type="text" maxLength={80} value={song.name ?? ''} placeholder={song.title} onChange={(event) => onRename(event.target.value)} />
    </label>
  );
}

/**
 * One song's poster: choose a style, then save or share it. The style also becomes the song's cover.
 * onRename(name), when given, adds a field for the song's name.
 */
export function PosterSheet({ song, style, onStyle, onRename = null, onClose }) {
  const ref = useRef(null);
  const [isBusy, setBusy] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const [canShare] = useState(() => canShareFile(probe()));
  const data = useMemo(() => posterSong(song), [song]);
  useEffect(() => {
    let isCurrent = true;
    loadPosterFonts(data).then(() => { if (isCurrent && ref.current) drawPoster(ref.current, style, data); });
    return () => { isCurrent = false; };
  }, [data, style]);

  const deliver = async (send) => {
    setBusy(true);
    setFailed(false);
    try {
      if (await send(await posterFile(style, data)) === 'failed') setFailed(true);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };
  return (
    <Sheet title={t('poster.title')} className={`is-narrow poster-sheet${onRename ? ' has-name' : ''}`} onClose={onClose}>
      {onRename && <SongName song={song} onRename={onRename} />}
      <canvas ref={ref} className="poster" width={POSTER.width} height={POSTER.height} role="img" aria-label={t('poster.of', { title: song.title })} />
      <div className="poster-styles" role="group" aria-label={t('poster.style')}>
        {POSTER_STYLES.map((id) => (
          <button key={id} type="button" aria-pressed={id === style} onClick={() => onStyle(id)}><CoverArt song={song} style={id} /><span>{t(`poster.${id}`)}</span></button>
        ))}
      </div>
      <div className="poster-actions">
        <button type="button" className={canShare ? 'pill is-quiet' : 'pill'} disabled={isBusy} onClick={() => deliver(saveFile)}>{t('poster.save')}</button>
        {canShare && <button type="button" className="pill" disabled={isBusy} onClick={() => deliver(shareFile)}>{t('poster.share')}</button>}
      </div>
      {hasFailed && <p className="poster-error" role="alert">{t('poster.failed')}</p>}
    </Sheet>
  );
}
