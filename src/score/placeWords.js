// Where a note is on a stringed instrument, in words.
import { STRINGED } from '../learn/instruments.js';
import { t } from '../ui/i18n/index.js';

/**
 * [the string, the place on it]. By number and fret, counted from a capo; players of bowed instruments call a string by its letter
 * and say the finger. Higher up, where the hand moves: the steps from the open string.
 */
export function placeWords({ string, fret }, instrument) {
  const { tuning, names, fingers } = STRINGED[instrument];
  const where = fingers ? t('score.stringNamed', { name: names[string] }) : t('score.string', { string: tuning.length - string });
  if (!fret) return [where, t('score.openString')];
  if (!fingers) return [where, t('score.fret', { fret })];
  return [where, fingers[fret] ? t(`score.finger.${fingers[fret]}`) : t('score.semitones', { count: fret })];
}
