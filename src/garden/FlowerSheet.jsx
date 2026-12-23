import { useEffect, useState } from 'react';
import { noteColor } from '../harmony/palette.js';
import { heardTitle } from '../heard/heardStore.js';
import { t, useLang } from '../ui/i18n/index.js';
import { canShareFile, saveFile, shareFile } from '../ui/shareFile.js';
import { FlowerArt } from './FlowerArt.jsx';
import { flowerCard } from './flowerCard.js';
import { CloseIcon, PlusIcon, ShareIcon, useFlowerSide } from './parts.jsx';

const NAME_WAIT_MS = 350; // the picture is made again once typing pauses

/** The picture to share, made ahead: phones only open the share menu straight from a tap. */
function useCard(flower, title) {
  const [file, setFile] = useState(null);
  useEffect(() => {
    let isWanted = true;
    setFile(null);
    const timer = setTimeout(() => {
      flowerCard(flower, title, () => isWanted).then((made) => { if (isWanted) setFile(made); }).catch(() => {});
    }, NAME_WAIT_MS);
    return () => { isWanted = false; clearTimeout(timer); };
  }, [flower, title]);
  return file;
}

/**
 * One song's flower on its own page. A new one can be named and kept (onKeep returns false when the browser would not
 * save it); one from the garden can be removed (onRemove).
 */
export function FlowerSheet({ flower, onKeep = null, onRemove = null, onClose }) {
  const lang = useLang();
  const [name, setName] = useState(flower.name ?? '');
  const [problem, setProblem] = useState(null);
  const [isAsking, setAsking] = useState(false);
  const title = heardTitle({ name, addedAt: flower.addedAt }, lang);
  const file = useCard(flower, title);
  const side = useFlowerSide();
  const share = async () => {
    setProblem(null);
    if (!canShareFile(file)) saveFile(file);
    else if (await shareFile(file) === 'failed') setProblem('garden.shareFailed');
  };
  const keep = () => setProblem(onKeep(name.trim() || null) ? null : 'garden.keepFailed');
  return (
    <section className="flower-sheet" aria-label={t('garden.bloomed')} style={{ '--glow': noteColor(flower.heart) }}>
      <button type="button" className="flower-close" aria-label={t('ar.close')} onClick={onClose}><CloseIcon /></button>
      <div className="flower-stage" style={{ width: side, height: side }}><FlowerArt flower={flower} side={side} /></div>
      <div className="flower-words">
        {onKeep
          ? <input className="flower-name" value={name} maxLength={60} placeholder={t('garden.namePlaceholder')} aria-label={t('garden.name')} enterKeyHint="done"
              onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
          : <h1 className="flower-name">{title}</h1>}
        <p role={problem || isAsking ? 'alert' : undefined}>{t(problem ?? (isAsking ? 'garden.removeAsk' : onKeep ? 'garden.bloomed' : 'garden.kept'))}</p>
      </div>
      <div className="flower-actions">
        {isAsking ? (
          <>
            <button type="button" onClick={onRemove}>{t('garden.remove')}</button>
            <button type="button" className="is-main" onClick={() => setAsking(false)}>{t('garden.back')}</button>
          </>
        ) : (
          <>
            {onKeep && <button type="button" onClick={keep}><PlusIcon />{t('garden.keep')}</button>}
            {onRemove && <button type="button" onClick={() => setAsking(true)}>{t('garden.remove')}</button>}
            <button type="button" className="is-main" disabled={!file} onClick={share}><ShareIcon />{t(file && !canShareFile(file) ? 'garden.save' : 'garden.share')}</button>
          </>
        )}
      </div>
    </section>
  );
}
