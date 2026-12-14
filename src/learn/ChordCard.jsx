import { harmonyColor } from '../harmony/colors.js';
import { chordRole, chordTones, shortName } from '../harmony/theory.js';
import { t } from '../ui/i18n/index.js';

const BLANK = '\u00a0'; // keeps every line's height when it has nothing to say

/** One chord as a learner needs it: colour, name, role in the key, notes. Fixed size, so nothing jumps. */
export function ChordCard({ title, chord, musicalKey = null, hint = null, isGuess = false }) {
  const role = chordRole(chord, musicalKey);
  const color = chord ? harmonyColor(chord.root, chord.quality) : 'transparent';
  const display = musicalKey ? { key: musicalKey } : null;
  return (
    <article className={`chord-card${isGuess ? ' is-guess' : ''}${chord ? '' : ' is-empty'}`} style={{ '--c': color }}>
      <h3 className="chord-card-title">{title}</h3>
      <p className="chord-card-name">{chord ? shortName(chord, display) : '—'}</p>
      <p className="chord-card-role">{role ? `${role.numeral} · ${t(`learn.fn.${role.function}`)}` : BLANK}</p>
      <p className="chord-card-tones">{chord ? chordTones(chord, display).join(' · ') : BLANK}</p>
      <p className="chord-card-hint">{hint ?? BLANK}</p>
    </article>
  );
}
