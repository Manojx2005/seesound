import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getPalette } from '../harmony/palette.js';
import { usePalette } from '../hooks/usePalette.js';
import { Icon } from '../ui/icons.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { t } from '../ui/i18n/index.js';
import { canShareFile, saveFile, shareFile } from '../ui/shareFile.js';
import { canWait, whenNear } from '../ui/whenNear.js';
import { hasCover, keepCover, takeCover } from './coverCache.js';
import { coverOf } from './coverStripe.js';
import { POSTER, POSTER_STYLES, drawCover } from './drawArt.js';
import { drawPoster, loadPosterFonts, posterFile } from './drawPoster.js';
import { posterSong } from './posterSong.js';

const COVER_PX = 400;
const THUMB_PX = 260;
const probe = () => new File([''], 'a.png', { type: 'image/png' });

/** What the pictures are drawn from. It stays the same object while only the name changes, so typing one redraws nothing. */
export function useArtSong(song, version) {
  const { id, stripe, keyLabel, loudness } = song;
  const content = JSON.stringify([id, stripe, keyLabel, loudness]);
  const palette = useDeferredValue(usePalette()); // pictures are slow to draw: they follow the colour picker when there is time
  return useMemo(() => posterSong(song, version), [content, version, palette]); // eslint-disable-line react-hooks/exhaustive-deps -- by content: lists read again hold new objects
}

/** Runs a job once the page has been painted, so that a press shows at once. Returns how to cancel it. */
function afterPaint(job) {
  let timer = 0;
  const frame = requestAnimationFrame(() => { timer = setTimeout(job); });
  return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
}

/** Everything a cover's picture depends on, as one text. */
const coverKey = ({ id, stripe, keyLabel, loudness }, style, version) => JSON.stringify([id, style, version, stripe, keyLabel, loudness, getPalette()]);

/** The song's first chords, over the cover until it is drawn. A cover that needed no waiting never has it. */
function CoverWait({ isWaiting, song }) {
  const [hasWaited] = useState(isWaiting);
  return hasWaited && <span className={`cover cover-wait${isWaiting ? '' : ' is-over'}`} style={{ '--stripe': coverOf(song) }} aria-hidden="true" />;
}

/** The middle of a song's poster, as its cover. It is drawn once it comes near the screen. Its parent is positioned. */
export function CoverArt({ song, style, version = 0, label = null }) {
  const ref = useRef(null);
  const data = useArtSong(song, version);
  const key = useMemo(() => coverKey(song, style, version), [data, style]); // eslint-disable-line react-hooks/exhaustive-deps -- data changes with all the rest
  const drawn = useRef(null); // the key of the picture on the canvas
  const [isWaiting, setWaiting] = useState(() => canWait() && !hasCover(key));
  useLayoutEffect(() => {
    const canvas = ref.current;
    const old = takeCover(key);
    if (old && old !== canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.setTransform(1, 0, 0, 1, 0, 0); // drawing a cover leaves its own scale behind
      ctx?.drawImage(old, 0, 0);
    }
    if (old) drawn.current = key;
    if (drawn.current === key) { setWaiting(false); return undefined; }
    return whenNear(canvas, () => { // a cover that is there already stays until its new picture is drawn
      drawCover(canvas, style, data);
      drawn.current = key;
      setWaiting(false);
    });
  }, [data, style, key]);
  useLayoutEffect(() => {
    const canvas = ref.current;
    return () => { if (drawn.current) keepCover(drawn.current, canvas); };
  }, []);
  return (
    <>
      <canvas ref={ref} className="cover" width={COVER_PX} height={COVER_PX} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} />
      <CoverWait isWaiting={isWaiting} song={song} />
    </>
  );
}

/** Every style as a small picture of this song, in one row. The pictures are drawn one after another, the chosen one first. */
function StyleRow({ data, style, onStyle }) {
  const row = useRef(null);
  const chosen = useRef(style);
  chosen.current = style;
  useEffect(() => { // only when the sheet opens: later the row stays where the finger left it
    const button = row.current.querySelector('[aria-pressed="true"]');
    row.current.scrollLeft = button.offsetLeft - row.current.offsetLeft - (row.current.clientWidth - button.offsetWidth) / 2;
  }, []);
  useEffect(() => {
    const waiting = [chosen.current, ...POSTER_STYLES.filter((id) => id !== chosen.current)];
    let cancel = () => {};
    const drawNext = () => {
      const id = waiting.shift();
      drawCover(row.current.querySelector(`[data-style="${id}"]`), id, data);
      if (waiting.length > 0) cancel = afterPaint(drawNext);
    };
    cancel = afterPaint(drawNext);
    return () => cancel();
  }, [data]);
  return (
    <div ref={row} className="poster-styles" role="group" aria-label={t('poster.style')}>
      {POSTER_STYLES.map((id) => (
        <button key={id} type="button" aria-pressed={id === style} onClick={() => onStyle(id)}>
          <canvas className="cover" data-style={id} width={THUMB_PX} height={THUMB_PX} aria-hidden="true" /><span>{t(`poster.${id}`)}</span>
        </button>
      ))}
    </div>
  );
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
 * One song's poster: choose a style, shuffle for another version of it, then save or share it. It also becomes the song's cover.
 * onStyle(style, version) is told both.
 * onRename(name), when given, adds a field for the song's name.
 */
export function PosterSheet({ song, style, version = 0, onStyle, onRename = null, onClose }) {
  const ref = useRef(null);
  const [isBusy, setBusy] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const [canShare] = useState(() => canShareFile(probe()));
  const art = useArtSong(song, version);
  const { title, artist } = song;
  const data = useMemo(() => ({ ...art, title, artist: artist || '' }), [art, title, artist]);
  useEffect(() => {
    let isCurrent = true;
    let cancel = () => {};
    loadPosterFonts(data).then(() => { if (isCurrent) cancel = afterPaint(() => drawPoster(ref.current, style, data)); });
    return () => { isCurrent = false; cancel(); };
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
      <StyleRow data={art} style={style} onStyle={(id) => onStyle(id, version)} />
      <div className="poster-actions">
        <button type="button" className="pill is-quiet" onClick={() => onStyle(style, version + 1)}><Icon name="shuffle" />{t('poster.shuffle')}</button>
        <button type="button" className={canShare ? 'pill is-quiet' : 'pill'} disabled={isBusy} onClick={() => deliver(saveFile)}>{t('poster.save')}</button>
        {canShare && <button type="button" className="pill" disabled={isBusy} onClick={() => deliver(shareFile)}>{t('poster.share')}</button>}
      </div>
      {hasFailed && <p className="poster-error" role="alert">{t('poster.failed')}</p>}
    </Sheet>
  );
}
