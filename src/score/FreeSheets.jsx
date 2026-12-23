import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { t } from '../ui/i18n/index.js';
import { CREDITS, FREE_SHEETS, openFreeSheet, SHEET_SITES } from './freeSheets.js';
import { sampleScore } from './sampleScore.js';

function PieceRow({ name, small, isBusy = false, onClick }) {
  return <button type="button" className="row" aria-busy={isBusy} onClick={onClick}><span>{name}<small>{small}</small></span><Icon name="chevron" /></button>;
}

/** Music that costs nothing: pieces that come with the app, and sites that have more. They are not kept under "Opened before": only so many are, and those are the person's own. */
export function FreeSheets({ onOpen, onClose }) {
  const [opening, setOpening] = useState(null); // the id of the piece being fetched
  const [hasFailed, setFailed] = useState(false);
  const work = useRef(null);
  useEffect(() => () => work.current?.abort(), []);
  const open = async (piece) => {
    work.current?.abort(); // another piece was chosen
    const { signal } = (work.current = new AbortController());
    setOpening(piece.id);
    setFailed(false);
    try {
      const score = await openFreeSheet(piece, { signal });
      signal.throwIfAborted();
      onOpen(score);
    } catch {
      if (signal.aborted) return;
      setOpening(null);
      setFailed(true);
    }
  };
  return (
    <Sheet title={t('score.free')} className="is-narrow score-free" onClose={onClose}>
      <h3>{t('score.free.here')}</h3>
      <div className="row-list">
        <PieceRow name={t('score.sampleTitle')} small={t('score.free.traditional')} onClick={() => onOpen(sampleScore(t('score.sampleTitle')))} />
        {FREE_SHEETS.map((piece) => (
          <PieceRow key={piece.id} name={piece.name} small={`${t(`score.composer.${piece.composer}`)} · ${piece.opus}`} isBusy={opening === piece.id} onClick={() => open(piece)} />
        ))}
      </div>
      <p className="score-free-note" role="status" data-tone={hasFailed ? 'error' : undefined}>{hasFailed ? t('score.free.failed') : <a href={CREDITS} target="_blank" rel="noopener noreferrer">{t('score.free.credits')}</a>}</p>
      <h3>{t('score.free.more')}</h3>
      <p>{t('score.free.how')}</p>
      <div className="row-list">
        {SHEET_SITES.map(({ id, name, url }) => <a key={id} className="row" href={url} target="_blank" rel="noopener noreferrer"><span>{name}<small>{t(`score.site.${id}`)}</small></span><Icon name="out" /></a>)}
      </div>
    </Sheet>
  );
}
