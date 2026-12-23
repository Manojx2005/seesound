import { useEffect, useMemo, useState } from 'react';
import { chordColor } from '../harmony/colors.js';
import { shortName } from '../harmony/theory.js';
import { parseSongFileName } from '../library/landmark.js';
import { lineIndexAt } from '../song/lyrics.js';
import { learnLyrics } from '../song/lyrica.js';
import { Icon } from '../ui/icons.jsx';
import { t } from '../ui/i18n/index.js';

const MAX_NAME = 120;

function Vocal({ line, time }) {
  const word = line.words?.find(w => w.time <= time && time < w.end);
  if (!word) return line.text || '♪';
  return <>{line.text.slice(0, word.index)}<strong aria-current="true">{word.text}</strong>{line.text.slice(word.index + word.text.length)}</>;
}

function Phrase({ lines, index, time, segments }) {
  const line = lines[index];
  if (!line) return null;
  const end = Math.min(line.end ?? Infinity, lines[index + 1]?.time ?? Infinity);
  const chords = segments.filter(s => s.start < end && s.end > line.time);
  return (
    <div className={time == null ? 'phrase upcoming' : 'phrase'}>
      {chords.length > 0 && <div className="phrase-chords">
        {chords.map(s => <span key={s.start} style={{ '--c': chordColor(s) }}
          aria-current={time != null && s.start <= time && time < s.end}>{shortName(s)}</span>)}
      </div>}
      <div dir="auto">{time == null ? line.text || '♪' : <Vocal line={line} time={time} />}</div>
    </div>
  );
}

/** Asks for the artist and title when they are not known, so nothing is sent before the learner says so. */
function LyricsSearch({ title: knownTitle, onSearch }) {
  const [artist, setArtist] = useState('');
  const [title, setTitle] = useState(knownTitle ?? '');
  const isComplete = Boolean(artist.trim() && title.trim());
  const search = (event) => {
    event.preventDefault();
    if (isComplete) onSearch({ artist: artist.trim(), title: title.trim() });
  };
  return (
    <details className="fold lyrics-search">
      <summary>{t('learn.searchLyrics')}<small>{t('learn.findLyricsNote')}</small></summary>
      <form onSubmit={search}>
        <label>{t('learn.artist')}<input className="field" type="text" maxLength={MAX_NAME} value={artist} onChange={(event) => setArtist(event.target.value)} /></label>
        <label>{t('learn.songTitle')}<input className="field" type="text" maxLength={MAX_NAME} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <button type="submit" className="pill is-quiet" disabled={!isComplete}>{t('learn.search')}</button>
      </form>
    </details>
  );
}

export function LearnLyrics({ song, fileName, fallback, time, segments = [] }) {
  const [approved, setApproved] = useState(null); // { fileName, artist, title } the learner agreed to send
  const [answer, setAnswer] = useState(null);
  const file = fileName && parseSongFileName(fileName);
  const target = song?.artist ? song : approved && approved.fileName === fileName ? approved : null;
  const artist = target?.artist;
  const title = target?.title;
  const direct = !song?.artist;
  const key = JSON.stringify([artist, title, direct]);
  useEffect(() => {
    if (!artist || !title) return undefined;
    const controller = new AbortController();
    learnLyrics(artist, title, direct, controller.signal).then(lyrics => {
      if (!controller.signal.aborted) setAnswer({ key, lyrics });
    });
    return () => controller.abort();
  }, [key, artist, title, direct]);

  if (!artist && file?.artist) return (
    <button type="button" className="row" onClick={() => setApproved({ ...file, fileName })}>
      <span>{t('learn.findLyrics', { artist: file.artist, title: file.title })}<small>{t('learn.findLyricsNote')}</small></span><Icon name="chevron" />
    </button>
  );
  const result = answer?.key === key ? answer.lyrics : null;
  const lyrics = result?.synced.length || result?.instrumental ? result : fallback ?? result;
  if (!lyrics && !artist) return <LyricsSearch key={fileName ?? ''} title={file?.title} onSearch={(names) => setApproved({ ...names, fileName })} />;
  if (!lyrics) {
    const isMissing = answer?.key === key;
    return <>
      <p className="lyrics-note">{t(isMissing ? 'learn.noLyrics' : 'learn.loadingLyrics')}</p>
      {isMissing && !song?.artist && <button type="button" className="text-button" onClick={() => setApproved(null)}>{t('learn.searchAgain')}</button>}
    </>;
  }
  if (lyrics.instrumental) return <p className="lyrics-note">{t('lyrics.instrumental')}</p>;
  const lines = lyrics.synced;
  if (!lines.length || time == null) return (
    <details className="fold learn-lyrics">
      <summary>{t(lines.length ? 'lyrics.noPosition' : 'lyrics.untimed')}</summary>
      <div className="plain-lyrics">{(lines.length ? lines : lyrics.plain).map((l, i) => <div key={i}>{l.text}</div>)}</div>
    </details>
  );
  return <SyncedLyrics key={key} lyrics={lyrics} time={time} segments={segments} />;
}

function SyncedLyrics({ lyrics, time, segments }) {
  const [offset, setOffset] = useState(0);
  // Shift vocal boundaries only. Chords and the player stay in recording time.
  const lines = useMemo(() => lyrics.synced.map(line => ({
    ...line, time: line.time + offset, end: (line.end ?? Infinity) + offset,
    words: line.words?.map(w => ({ ...w, time: w.time + offset, end: w.end + offset })),
  })), [lyrics, offset]);
  const index = lineIndexAt(lines, time);
  const gap = index < 0 || time >= lines[index].end;
  return (
    <section className="learn-lyrics" aria-label={t('learn.lyrics')}>
      <div className="phrase-header">
        <span>{t('learn.lyrics')} · {lyrics.source ?? 'LRCLIB'}</span>
        <div className="lyric-offset">
          <button type="button" aria-label={t('learn.earlier')} title={t('learn.earlier')} onClick={() => setOffset(offset - 0.5)}>−</button>
          <output>{offset > 0 ? '+' : ''}{offset.toFixed(1)} s</output>
          <button type="button" aria-label={t('learn.later')} title={t('learn.later')} onClick={() => setOffset(offset + 0.5)}>+</button>
        </div>
      </div>
      {gap ? <div className="phrase">♪</div> : <Phrase lines={lines} index={index} time={time} segments={segments} />}
      <Phrase lines={lines} index={index + 1} segments={segments} />
    </section>
  );
}
