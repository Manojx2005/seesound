import { NoteColours } from '../learn/NoteColours.jsx';
import { Icon } from '../ui/icons.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { t } from '../ui/i18n/index.js';

/** Which colour is which note, one press away from every page. chord: the one playing now, or null. */
export function ColoursSheet({ musicalKey, chord, onGame, onClose }) {
  return (
    <Sheet title={t('colours.title')} className="is-narrow" onClose={onClose}>
      <NoteColours musicalKey={musicalKey} now={chord} />
      {onGame && <div className="row-list"><button type="button" className="row" onClick={onGame}><span>{t('colourGame.open')}<small>{t('colourGame.open.hint')}</small></span><Icon name="chevron" /></button></div>}
    </Sheet>
  );
}
