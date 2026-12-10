import { useEffect, useMemo, useState } from 'react';
import { spellNote } from '../../sound/notes/spelling.js';
import { t } from '../../ui/i18n/index.js';
import { NoteRoll } from './NoteRoll.jsx';

const subscribe = () => () => {};

function FileNotes({ result, player = null }) {
  const [cursor, setCursor] = useState(null);
  const [liveTime, setLiveTime] = useState(() => player?.currentTime ?? 0);
  useEffect(() => {
    if (!player) return undefined;
    const sync = () => setLiveTime(player.currentTime ?? 0);
    sync();
    const events = ['timeupdate', 'seeked', 'play', 'pause'];
    for (const name of events) player.addEventListener(name, sync);
    return () => {
      for (const name of events) player.removeEventListener(name, sync);
    };
  }, [player]);
  const follow = player && (liveTime > 0 || !player.paused)
    ? Math.min(result.seconds, Math.max(0, liveTime))
    : Math.min(10, result.seconds);
  const seconds = cursor ?? follow;
  const notes = useMemo(() => result.notes.map((note, index) => ({
    ...note, id: 'piano-' + index, name: spellNote(note.midi),
  })), [result]);
  const store = useMemo(() => {
    const end = seconds * 1000;
    const history = [{ frame: { t: end, notes: [] }, noteSource: 'transkun',
      noteHistory: notes.filter((note) => note.t0 <= end && note.t1 > end - 10000) }];
    return { subscribe, snapshot: () => history };
  }, [notes, seconds]);
  const end = seconds * 1000;
  const start = end - 10000;
  const pedal = result.pedal.filter(({ t0, t1 }) => t0 <= end && t1 > start);
  return <>
    <p>{t('fileAnalysis.pianoSummary', { notes: notes.length, pedal: result.pedal.length })}</p>
    <div className="lens-actions">
      <label className="file-analysis-cursor">{t('fileAnalysis.position', { seconds: seconds.toFixed(1) })}
        <input type="range" min="0" max={result.seconds} step="any" value={seconds}
          onChange={(event) => setCursor(event.target.valueAsNumber)} />
      </label>
      {player && cursor !== null && (
        <button className="lens-button" type="button" onClick={() => setCursor(null)}>{t('fileAnalysis.follow')}</button>
      )}
    </div>
    <NoteRoll store={store} />
    {result.pedal.length > 0 && <div className="file-analysis-pedal" role="img" aria-label={t('fileAnalysis.pedalHistory', {
      intervals: pedal.map(({ t0, t1 }) => `${(t0 / 1000).toFixed(1)}–${(t1 / 1000).toFixed(1)}`).join(', '),
    })}>
      {pedal.map(({ t0, t1 }) => {
        const left = (Math.max(t0, start) - start) / 100;
        const width = (Math.min(t1, end) - start) / 100 - left;
        return <span key={t0} style={{ left: left + '%', width: width + '%' }} aria-hidden="true" />;
      })}
    </div>}
  </>;
}

function statusText({ busy, error }) {
  if (busy) return t('fileAnalysis.working');
  return error ? t('fileAnalysis.' + error) : '';
}

export function FileAnalysis({ analysis, player = null }) {
  if (!analysis.enabled) return null;
  const { piano, beats } = analysis.results;
  return <section className="panel file-analysis" aria-label={t('fileAnalysis.title')}>
    <h2>{t('fileAnalysis.title')}</h2>
    <div className="lens-actions">
      <button className="lens-button" type="button" disabled={analysis.busy}
        onClick={() => analysis.analyze('piano')}>{t('fileAnalysis.piano')}</button>
      <button className="lens-button" type="button" disabled={analysis.busy}
        onClick={() => analysis.analyze('beats')}>{t('fileAnalysis.beats')}</button>
    </div>
    {/* One reserved line for progress and errors, so starting or finishing an analysis never moves the results. */}
    <p className="file-analysis-status" role="status" data-error={Boolean(analysis.error) && !analysis.busy}>
      {statusText(analysis)}
    </p>
    {beats && <p>{beats.beats.length
      ? t('fileAnalysis.beatSummary', { beats: beats.beats.length, downbeats: beats.downbeats.length })
      : t('fileAnalysis.noBeats')}</p>}
    {piano && <FileNotes key={piano.inferenceMs} result={piano} player={player} />}
  </section>;
}
