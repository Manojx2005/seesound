import { useState } from 'react';
import { BarList } from '../ui/BarList.jsx';
import { t, useLang } from '../ui/i18n/index.js';
import { genreName } from '../ui/i18n/terms.js';

const SHOWN = 3;
const SHOWN_OPEN = 6;

/** rows: [{ label, name, group, score }], the likeliest first. */
export function GenreList({ rows }) {
  useLang();
  const [isOpen, setOpen] = useState(false);
  const slots = isOpen ? SHOWN_OPEN : SHOWN;
  const shown = (rows ?? []).slice(0, slots).map(({ label, name, group, score }) => ({ id: label, label: genreName(name), detail: isOpen && group ? genreName(group) : null, score }));
  return (
    <BarList title={t('genres.title')} rows={shown} slots={slots} note={rows ? '' : t('genres.empty')}
      more={{ label: isOpen ? t('list.fewer') : t('genres.more'), isOpen, isIdle: (rows?.length ?? 0) <= SHOWN, onClick: () => setOpen(!isOpen) }} />
  );
}
