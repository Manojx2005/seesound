import { chordStyle } from '../harmony/ink.js';
import { harmonyColor } from '../harmony/colors.js';
import { chordPitches, chordRole, chordTones, shortName } from '../harmony/theory.js';
import { t } from '../ui/i18n/index.js';
import { keyLabel } from '../ui/i18n/terms.js';

/** The chord now, taken apart: its notes in their colours, its job in the key, and why the next one is expected. */
export function ChordNotes({ chord, musicalKey, soundingKey, capo, nextReason, progression }) {
  if (!chord) return null;
  const display = musicalKey ? { key: musicalKey } : null;
  const role = chordRole(chord, musicalKey);
  const names = chordTones(chord, display);
  return (
    <section className="chord-notes" aria-label={t('learn.now')}>
      <h3>{shortName(chord, display)}</h3>
      <ol>{chordPitches(chord).map((pitch, i) => <li key={pitch} style={chordStyle(harmonyColor(pitch, 'major'))}>{names[i]}</li>)}</ol>
      {role && <p>{role.numeral} · {t(`learn.fn.${role.function}`)}</p>}
      {capo > 0 && soundingKey && <p>{t('learn.capoSounding', { key: keyLabel(soundingKey.label) })}</p>}
      {nextReason && <p>{t('learn.next')}{': '}{nextReason}</p>}
      {progression && <p>{progression}</p>}
    </section>
  );
}
