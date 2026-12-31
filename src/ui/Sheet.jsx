import { useId, useLayoutEffect, useRef } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion.js';
import { t } from './i18n/index.js';
import { Icon } from './icons.jsx';

const LEAVE_MS = 180;
// Only where it ends: a sheet closed while still opening leaves from where it is.
const LEAVE = [{ opacity: 0, transform: 'translate(var(--sheet-x), var(--sheet-y))' }];

function openDialog(dialog, isModal) {
  if (dialog.open) return;
  const show = isModal ? dialog.showModal : dialog.show;
  if (show) show.call(dialog);
  else dialog.setAttribute('open', ''); // no dialog support: still readable, still closes
}

/**
 * Details on demand: a panel from the side on a computer, from below on a phone. Mounted while it is open.
 * isModal: false keeps the page behind it usable (lyrics while playing along). Escape, the backdrop and × close it.
 */
export function Sheet({ title, isModal = true, className = '', onClose, children }) {
  const ref = useRef(null);
  const isLeaving = useRef(false);
  const id = useId();
  const isReduced = useReducedMotion();
  // Closing before the node leaves the page gives the focus back to the control that opened it.
  useLayoutEffect(() => {
    const dialog = ref.current;
    openDialog(dialog, isModal);
    return () => dialog.close?.();
  }, [isModal]);

  const leave = () => {
    const dialog = ref.current;
    if (isReduced || !dialog.animate) { onClose(); return; }
    if (isLeaving.current) return; // a second press would close whatever opens next
    isLeaving.current = true;
    dialog.dataset.leaving = ''; // the page behind it brightens again (sheet.css)
    dialog.animate(LEAVE, { duration: LEAVE_MS, easing: 'ease-in', fill: 'forwards' }).finished.then(onClose, onClose);
  };
  const onCancel = (event) => { event.preventDefault(); leave(); };
  const onClosed = () => { if (!ref.current?.open) onClose(); }; // the browser may close it without asking first
  const onKeyDown = (event) => { if (event.key === 'Escape' && !isModal) leave(); };
  const onClick = (event) => { if (isModal && event.target === ref.current) leave(); };
  return (
    <dialog ref={ref} className={`sheet ${className}`} aria-labelledby={id} onCancel={onCancel} onClose={onClosed} onKeyDown={onKeyDown} onClick={onClick}>
      <div className="sheet-body">
        <header className="sheet-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-button" aria-label={t('sheet.close')} onClick={leave}><Icon name="close" /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
