import { useState } from 'react';
import { BarList } from '../ui/BarList.jsx';
import { t, useLang } from '../ui/i18n/index.js';
import { genreName } from '../ui/i18n/terms.js';

const SHOWN = 3;
const SHOWN_OPEN = 6;

/** rows: [{ label, name, group, score }]; isDetailed = rows come from MAEST's 400 styles. */
export function GenreList({ rows, isDetailed = false }) {
  useLang();
  const [isOpen, setOpen] = useState(false);
  const slots = isOpen ? SHOWN_OPEN : SHOWN;
  const shown = (rows ?? []).slice(0, slots).map(({ label, name, group, score }) => ({ id: label, label: genreName(name), detail: isOpen && group ? genreName(group) : null, score }));
  return (
    <BarList title={isDetailed ? t('genres.titleStyles') : t('genres.title')} rows={shown} slots={slots} note={rows ? '' : t('genres.empty')}
      more={{ label: isOpen ? t('list.fewer') : t('genres.more'), isOpen, isIdle: (rows?.length ?? 0) <= SHOWN, onClick: () => setOpen(!isOpen) }} />
  );
}

/** One line about the detailed-style model (MAEST) while it downloads or if it fails. */
export function DeepNote({ status }) {
  useLang();
  if (status.status === 'ready') return null;
  let text = t('deep.pending');
  if (status.status === 'loading') {
    text = status.total > 1e6
      ? t('deep.loadingMb', { loaded: (status.loaded / 1e6).toFixed(0), total: (status.total / 1e6).toFixed(0) })
      : t('deep.loading');
  }
  if (status.status === 'error') text = t('deep.error');
  return <p className="deep-note">{text}</p>;
}
