import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { POSTER, drawArt } from '../poster/drawArt.js';
import { PosterSheet, useArtSong } from '../poster/PosterSheet.jsx';
import { usePosterStyles } from '../poster/usePosterStyles.js';
import { Icon } from '../ui/icons.jsx';
import { t, useLang } from '../ui/i18n/index.js';
import { heardTitle } from './heardStore.js';

const SCALE = 0.3;
const DETAIL = 0.3; // small enough to redraw on every chord

function SmallPoster({ song, style, version }) {
  const ref = useRef(null);
  const data = useArtSong(song, version); // the same until a chord arrives: Listen renders far more often
  useLayoutEffect(() => {
    const ctx = ref.current.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    drawArt(ctx, style, data, DETAIL);
  }, [data, style]);
  return <canvas ref={ref} className="live-poster-art" width={POSTER.width * SCALE} height={POSTER.height * SCALE} aria-hidden="true" />;
}

/** The poster of the song in the air, growing in the corner of Listen chord by chord. A press opens it. */
export function LivePoster({ heard }) {
  const lang = useLang();
  const { styleOf, versionOf, setStyle } = usePosterStyles();
  const [isOpen, setOpen] = useState(false);
  const { current, isOwn, rename } = heard;
  const song = useMemo(() => current && { ...current, title: isOwn ? current.title : heardTitle(current, lang) }, [current, isOwn, lang]);
  return (
    <>
      <button type="button" className="live-poster" disabled={!song} onClick={() => setOpen(true)}>
        {song ? <SmallPoster song={song} style={styleOf(song.id)} version={versionOf(song.id)} /> : <span className="live-poster-art is-empty"><Icon name="poster" /></span>}
        {t('poster.title')}
      </button>
      {isOpen && song && <PosterSheet song={song} style={styleOf(song.id)} version={versionOf(song.id)} onStyle={(...choice) => setStyle(song.id, ...choice)}
        onRename={isOwn ? null : (name) => rename(current, name)} onClose={() => setOpen(false)} />}
    </>
  );
}
