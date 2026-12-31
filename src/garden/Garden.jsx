import { useState } from 'react';
import { heardTitle } from '../heard/heardStore.js';
import { t, useLang } from '../ui/i18n/index.js';
import { FlowerArt } from './FlowerArt.jsx';
import { FlowerSheet } from './FlowerSheet.jsx';
import { readGarden, uproot } from './gardenStore.js';
import { CloseIcon, PlusIcon } from './parts.jsx';

const SIDE = 176;

/** Every song that was kept, as its flower. Press one to see it large, share it or take it out. */
export function Garden({ onGrow, onClose }) {
  const lang = useLang();
  const [flowers, setFlowers] = useState(readGarden);
  const [openId, setOpenId] = useState(null);
  const open = flowers.find(({ id }) => id === openId);
  return (
    <section className="garden" aria-label={t('garden.title')}>
      <header className="garden-head">
        <h1>{t('garden.title')}</h1>
        <button type="button" className="flower-close" aria-label={t('ar.close')} onClick={onClose}><CloseIcon /></button>
      </header>
      {flowers.length === 0 ? <p className="garden-empty">{t('garden.empty')}</p> : (
        <ul className="garden-bed">
          {flowers.map((flower) => (
            <li key={flower.id}>
              <button type="button" onClick={() => setOpenId(flower.id)}>
                <FlowerArt flower={flower} side={SIDE} isLazy />
                <span>{heardTitle(flower, lang)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flower-actions garden-foot"><button type="button" className="is-main" onClick={onGrow}><PlusIcon />{t('garden.grow')}</button></div>
      {open && <FlowerSheet key={open.id} flower={open} onClose={() => setOpenId(null)} onRemove={() => { setFlowers(uproot(open.id)); setOpenId(null); }} />}
    </section>
  );
}
