import { useState } from 'react';
import { BarList, percent } from '../ui/BarList.jsx';
import { t, useLang } from '../ui/i18n/index.js';

const SHOWN = 3;

function noteFor(japanese, status) {
  if (japanese) return t('japan.not');
  if (status === 'error') return t('japan.error');
  return status === 'loading' ? t('japan.loading') : t('japan.pending');
}

/** Rows for the likely styles, each with its share. */
const styleRows = (japanese) => (japanese.ranked ?? []).map(({ id, label, share }) => ({ id, label, score: share }));

/**
 * How likely the music is Japanese, and which style.
 * japanese: the verdict of CLAP or of the song itself ({ japanese, top, ranked }); isJapanese: steady on/off.
 */
export function JapanCard({ japanese, isJapanese, status }) {
  useLang();
  const [isOpen, setOpen] = useState(false);
  const all = japanese && isJapanese ? styleRows(japanese) : [];
  return (
    <BarList title={t('japan.title')} aside={japanese && percent(japanese.japanese)} rows={isOpen ? all : all.slice(0, SHOWN)} slots={SHOWN}
      note={noteFor(japanese, status)}
      more={{ label: isOpen ? t('list.fewer') : t('japan.more'), isOpen, isIdle: all.length <= SHOWN, onClick: () => setOpen(!isOpen) }} />
  );
}
