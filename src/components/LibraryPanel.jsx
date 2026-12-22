import { memo, useState } from 'react';
import { harmonyColor } from '../harmony/colors.js';
import { heardTitle } from '../heard/heardStore.js';
import { CoverArt, PosterSheet } from '../poster/PosterSheet.jsx';
import { usePosterStyles } from '../poster/usePosterStyles.js';
import { Icon } from '../ui/icons.jsx';
import { t, useLang } from '../ui/i18n/index.js';
import { keyLabel } from '../ui/i18n/terms.js';
import { FilePicker } from './Controls.jsx';

const MAX_LISTED = 10;
const MAX_HEARD_LISTED = 4; // the listener's own songs stay in sight below them
const COVER_CHORDS = 18; // enough to look like the song, few enough to be told apart
const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

function chordText(song) {
  if (song.chartFailed) return t('progressions.libraryFailed');
  if (song.chordCount == null) return t('progressions.libraryUpgrade');
  return song.chordCount === 0 ? t('progressions.libraryEmpty') : t('progressions.librarySaved', { count: song.chordCount });
}

/** A song's chords as one strip of colour, in the order they are played. Drawn as one gradient, not hundreds of elements. */
export function stripeGradient(stripe) {
  const total = stripe.reduce((sum, { length }) => sum + length, 0);
  let at = 0;
  const stops = stripe.map(({ root, quality, length }) => {
    const from = (100 * at) / total;
    at += length;
    return `${harmonyColor(root, quality)} ${from.toFixed(2)}% ${((100 * at) / total).toFixed(2)}%`;
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

/** The opening chords of a song, as its cover. */
export const coverOf = (song) => (song?.stripe?.length ? stripeGradient(song.stripe.slice(0, COVER_CHORDS)) : null);

/** A song as a cover made of its own chords. The whole tile opens it; the corner buttons show its poster and remove it. */
const SongCover = memo(function SongCover({ song, style, version, onRemove, onOpen, onPoster }) {
  const text = chordText(song);
  const hasArt = song.stripe?.length > 0;
  const canOpen = Boolean(onOpen) && song.chordCount > 0;
  const about = [song.artist, minutes(song.durationS)].filter(Boolean).join(' · ');
  return (
    <li className="song-cover">
      <div className="cover-art">
        {hasArt
          ? <CoverArt song={song} style={style} version={version} label={text} />
          : <p className="cover is-empty">{text}</p>}
        {hasArt && <button type="button" className="cover-poster" aria-label={t('poster.open', { title: song.title })} onClick={() => onPoster(song.id)}>{t('poster.title')}</button>}
      </div>
      {canOpen
        ? <button type="button" className="cover-name" aria-label={t('library.open', { title: song.title })} onClick={() => onOpen(song)}>{song.title}</button>
        : <p className="cover-name">{song.title}</p>}
      <small>{about}</small>
      <button type="button" className="icon-button cover-remove" onClick={() => onRemove(song.id)} aria-label={t('library.remove', { title: song.title })}><Icon name="close" size={16} /></button>
    </li>
  );
});

/** A song that was heard, not added: its whole tile opens its poster. */
const HeardCover = memo(function HeardCover({ song, title, style, version, onRemove, onPoster }) {
  return (
    <li className="song-cover">
      <div className="cover-art"><CoverArt song={song} style={style} version={version} /><span className="cover-poster" aria-hidden="true">{t('poster.title')}</span></div>
      <button type="button" className="cover-name" aria-label={t('poster.open', { title })} onClick={() => onPoster(song.id)}>{title}</button>
      <button type="button" className="icon-button cover-remove" onClick={() => onRemove(song.id)} aria-label={t('library.remove', { title })}><Icon name="close" size={16} /></button>
    </li>
  );
});

/** The songs heard lately, by the microphone or from a file. */
function HeardSongs({ heard, posters, onPoster }) {
  const lang = useLang();
  const [isAllShown, setAllShown] = useState(false);
  const { songs, remove } = heard;
  const hidden = isAllShown ? 0 : songs.length - MAX_HEARD_LISTED;
  return (
    <section className="heard-songs" aria-labelledby="heard-title">
      <h2 id="heard-title">{t('heard.songs')}</h2>
      <ul>{(isAllShown ? songs : songs.slice(0, MAX_HEARD_LISTED)).map((song) => (
        <HeardCover key={song.id} song={song} title={heardTitle(song, lang)} style={posters.styleOf(song.id)} version={posters.versionOf(song.id)} onRemove={remove} onPoster={onPoster} />
      ))}</ul>
      {hidden > 0 && <button type="button" className="text-button" onClick={() => setAllShown(true)}>{t('library.more', { count: hidden })}</button>}
    </section>
  );
}

const NOTHING_HEARD = Object.freeze({ songs: [], remove: () => {}, rename: () => {} });

/**
 * The Songs page: the listener's own songs as covers of colour. children: the song playing now, which takes the large
 * tile. onOpen plays a song's chords in Play; onFindName opens the online name search. heard: the songs heard lately (useHeardSongs). Everything stays in this browser.
 */
export function LibraryPanel({ library, heard = NOTHING_HEARD, onOpen = null, onFindName = null, children = null }) {
  const lang = useLang();
  const [isAllShown, setAllShown] = useState(false);
  const [posterId, setPosterId] = useState(null);
  const posters = usePosterStyles();
  const { songs, adding, error, addFiles, removeSong } = library;
  const heardOf = heard.songs.find(({ id }) => id === posterId);
  const posterOf = heardOf ? { ...heardOf, title: heardTitle(heardOf, lang) } : songs.find(({ id }) => id === posterId);
  const hasHeard = heard.songs.length > 0;
  const hidden = songs.length - MAX_LISTED;
  const isEmpty = songs.length === 0 && !children && !hasHeard;
  return (
    <section className="library" aria-labelledby="library-title">
      <header className="page-head">
        <h1 id="library-title">{t('library.title')}</h1>
        <div className="page-tools">
          {onFindName && <button type="button" className="pill is-quiet" onClick={onFindName}><Icon name="search" /><span>{t('song.title')}</span></button>}
          <FilePicker className="pill library-add" isMultiple onFiles={addFiles}><Icon name="plus" /><span>{t('library.add')}</span></FilePicker>
        </div>
      </header>
      {adding.length > 0 && <p className="library-status" role="status">
        {t('library.adding', { names: adding.map((a) => t('quote', { text: a.title })).join(', ') })}
      </p>}
      {error && <p className="library-status is-error" role="alert">{error}</p>}
      {isEmpty && adding.length === 0 && (
        <FilePicker className="library-empty" isMultiple onFiles={addFiles}><span className="listen-disc"><Icon name="plus" size={34} /></span>{t('library.empty')}</FilePicker>
      )}
      {hasHeard && <HeardSongs heard={heard} posters={posters} onPoster={setPosterId} />}
      {hasHeard && (songs.length > 0 || children) && <h2 className="covers-title">{t('library.added')}</h2>}
      <div className="covers">
        {children}
        <ul>{(isAllShown ? songs : songs.slice(0, MAX_LISTED)).map((song) => <SongCover key={song.id} song={song} style={posters.styleOf(song.id)} version={posters.versionOf(song.id)} onRemove={removeSong} onOpen={onOpen} onPoster={setPosterId} />)}</ul>
      </div>
      {hidden > 0 && !isAllShown && <button type="button" className="text-button" onClick={() => setAllShown(true)}>{t('library.more', { count: hidden })}</button>}
      {posterOf && <PosterSheet song={posterOf} style={posters.styleOf(posterId)} version={posters.versionOf(posterId)} onStyle={(...choice) => posters.setStyle(posterId, ...choice)}
        onRename={heardOf ? (name) => heard.rename(heardOf, name) : null} onClose={() => setPosterId(null)} />}
    </section>
  );
}
