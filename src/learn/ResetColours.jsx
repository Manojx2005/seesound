import { SEESOUND, resetPalette } from '../harmony/palette.js';
import { usePalette } from '../hooks/usePalette.js';
import { t } from '../ui/i18n/index.js';

/** Brings SeeSound's own colours back. Stays in its place, switched off, while they are in use. */
export function ResetColours({ className }) {
  const isOwn = usePalette().some((color, i) => color !== (SEESOUND[i] ?? null));
  return <button type="button" className={className} disabled={!isOwn} onClick={resetPalette}>{t('colours.reset')}</button>;
}
