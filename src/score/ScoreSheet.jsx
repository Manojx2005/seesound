import { useEffect, useRef, useState } from 'react';
import { FilePicker } from '../components/Controls.jsx';
import { Icon } from '../ui/icons.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { t, useLang } from '../ui/i18n/index.js';
import { FreeSheets } from './FreeSheets.jsx';
import { useKeptScores } from './keptScores.js';
import { readScore } from './readScore.js';
import './score.css';

/** What is going on while pictures are read. The bar shows how far, so a screen reader is not told every step. */
function progressText(progress) {
  if (!progress) return null;
  return t('loading' in progress ? 'score.loading' : 'score.reading');
}

/** One the person wrote: opened to practise, changed, or deleted. Deleting asks once more, as there is no other copy. */
function OwnRow({ item, onOpen, onWrite, onRemove }) {
  const [isAsking, setAsking] = useState(false);
  const title = item.score.title.trim() || t('write.untitled');
  return (
    <li>
      <button type="button" className="row" disabled={!item.score.parts[0].steps.length} onClick={() => onOpen(item)}><span>{title}</span></button>
      {isAsking ? (
        <>
          <button type="button" className="pill is-quiet score-delete" onClick={() => onRemove(item.id)}>{t('write.delete')}</button>
          <button type="button" className="pill is-quiet" onClick={() => setAsking(false)}>{t('write.keep')}</button>
        </>
      ) : (
        <>
          <button type="button" className="pill is-quiet" aria-label={t('write.changeNamed', { title })} onClick={() => onWrite(item.score.own)}>{t('write.change')}</button>
          <button type="button" className="icon-button" aria-label={t('score.remove', { title })} onClick={() => setAsking(true)}><Icon name="close" /></button>
        </>
      )}
    </li>
  );
}

/** Adds a score: a file, one opened before, one's own, or free sheet music. Without one, a recording's chords can be practised. */
export function ScoreSheet({ onOpen, onWrite, onRecording, onClose }) {
  const lang = useLang();
  const { opened, own, keep, remove } = useKeptScores();
  const [state, setState] = useState({ isOpening: false, error: null });
  const [isFree, setFree] = useState(false);
  const work = useRef(null);
  useEffect(() => () => work.current?.abort(), []); // closing the sheet stops the reading
  const openFiles = async (files) => {
    const { signal } = (work.current = new AbortController());
    const [file] = files;
    setState({ isOpening: true, error: null });
    try {
      const read = await readScore(files, { signal, onProgress: (progress) => setState({ isOpening: true, error: null, progress }) });
      signal.throwIfAborted();
      const score = { ...read, title: read.title ?? t('score.photoTitle', { date: new Date(file.lastModified).toLocaleDateString(lang) }) };
      keep(read.title ? file.name : `${file.name} ${file.lastModified}`, score);
      onOpen(score);
    } catch (error) {
      if (signal.aborted) return;
      setState({ isOpening: false, error: t(error.key ?? 'score.error.unread') });
    }
  };
  const openKept = ({ id, score }) => { keep(id, score); onOpen(score); };
  if (isFree) return <FreeSheets onOpen={onOpen} onClose={() => setFree(false)} />;
  return (
    <Sheet title={t('score.title')} className="is-narrow" onClose={onClose}>
      <div className="score-add">
        <p>{t('score.lede')}</p>
        {/* No list of types: phones grey out score files whose type they do not know. The file itself is checked. */}
        <FilePicker className="pill" isReady={!state.isOpening} accept={undefined} isMultiple onFiles={openFiles}><Icon name="score" />{t(state.isOpening ? 'score.opening' : 'score.choose')}</FilePicker>
        <FilePicker className="pill is-quiet score-camera" isReady={!state.isOpening} accept="image/*" capture="environment" onFiles={openFiles}>{t('score.camera')}</FilePicker>
        <p className="score-kinds" role="status" data-tone={state.error ? 'error' : undefined}>{state.error ?? progressText(state.progress) ?? t('score.kinds')}</p>
        <progress className="score-reading" data-on={Boolean(state.progress)} aria-hidden="true" value={state.progress?.loading ?? state.progress?.reading ?? 0} />
      </div>
      <div className="row-list">
        <button type="button" className="row" disabled={state.isOpening} onClick={() => onWrite(null)}><span>{t('write.start')}<small>{t('write.start.hint')}</small></span><Icon name="chevron" /></button>
        <button type="button" className="row" disabled={state.isOpening} onClick={() => setFree(true)}><span>{t('score.free')}<small>{t('score.free.hint')}</small></span><Icon name="chevron" /></button>
        <FilePicker className="row" isReady={!state.isOpening} onFiles={([file]) => onRecording(file)}><span>{t('score.recording')}</span><Icon name="chevron" /></FilePicker>
      </div>
      {own.length > 0 && (
        <section className="score-kept">
          <h3>{t('write.own')}</h3>
          <ul className="row-list">{own.map((item) => <OwnRow key={item.id} item={item} onOpen={openKept} onWrite={onWrite} onRemove={remove} />)}</ul>
        </section>
      )}
      {opened.length > 0 && (
        <section className="score-kept">
          <h3>{t('score.recent')}</h3>
          <ul className="row-list">
            {opened.map((item) => (
              <li key={item.id}>
                <button type="button" className="row" onClick={() => openKept(item)}><span>{item.score.title}</span></button>
                <button type="button" className="icon-button" aria-label={t('score.remove', { title: item.score.title })} onClick={() => remove(item.id)}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  );
}
