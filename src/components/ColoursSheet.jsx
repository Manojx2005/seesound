import { NoteColours } from '../learn/NoteColours.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { t } from '../ui/i18n/index.js';

/** Which colour is which note, one press away from every page. chord: the one playing now, or null. */
export function ColoursSheet({ musicalKey, chord, onClose }) {
  return <Sheet title={t('colours.title')} className="is-narrow" onClose={onClose}><NoteColours musicalKey={musicalKey} now={chord} /></Sheet>;
}
