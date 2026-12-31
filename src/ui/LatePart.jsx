import { useEffect, useState, useSyncExternalStore } from 'react';
import { t, useLang } from './i18n/index.js';
import { Sheet } from './Sheet.jsx';

const SLOW_MS = 300; // before this, a word about waiting would only flash

/** children(module) once the part is here: at once, in the same drawing, if it is. Until then waiting({ isFailed, retry }). */
export function LatePart({ part, waiting, children }) {
  const status = useSyncExternalStore(part.subscribe, part.status);
  useEffect(() => { part.load(); }, [part]);
  return status === 'ready' ? children(part.module()) : waiting({ isFailed: status === 'failed', retry: part.load });
}

/** What is said meanwhile: nothing at first, then that it is coming, or that it did not come and a way to try again. */
function useNote({ isFailed, retry }) {
  useLang();
  const [isSlow, setSlow] = useState(false);
  const [isAgain, setAgain] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!isSlow && !isFailed && !isAgain) return null;
  return (
    <div className="late-note">
      <p role={isFailed ? 'alert' : 'status'}>{t(isFailed ? 'error.modelLoad' : 'status.loading')}</p>
      {/* Stays while it tries, so the focus is not lost. */}
      {(isFailed || isAgain) && <button type="button" className="pill" onClick={() => { setAgain(true); retry(); }}>{t('arQr.retry')}</button>}
    </div>
  );
}

function WaitingPage({ tab, ...state }) {
  return <main id={`view-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>{useNote(state)}</main>;
}

function WaitingSheet({ title, onClose, ...state }) {
  const note = useNote(state);
  return note && <Sheet title={title} className="is-narrow" onClose={onClose}>{note}</Sheet>;
}

/** A page of a late part. tab: whose page it is. */
export const LatePage = ({ part, tab, children }) => <LatePart part={part} waiting={(state) => <WaitingPage tab={tab} {...state} />}>{children}</LatePart>;

/** A sheet of a late part. title and onClose: for the sheet that says it is not here yet. */
export const LateSheet = ({ part, title, onClose, children }) => <LatePart part={part} waiting={(state) => <WaitingSheet title={title} onClose={onClose} {...state} />}>{children}</LatePart>;
