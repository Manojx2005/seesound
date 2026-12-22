import { shortName } from '../harmony/theory.js';
import { BigChord } from '../visual/LiveStage.jsx';

const BLANK = '\u00a0'; // keeps every line's height when it has nothing to say

/**
 * One chord as a player needs it: how to hold it and its name in large type. Fixed size, so nothing jumps.
 * isNext: the smaller card for the chord to get ready for. diagram: the fingering; beat: the beat dots; hint: one short line.
 */
export function ChordCard({ title, chord, musicalKey = null, hint = null, isGuess = false, isNext = false, diagram = null, beat = null }) {
  const name = chord ? shortName(chord, musicalKey ? { key: musicalKey } : null) : null;
  const classes = ['chord-card', isNext && 'is-next', isGuess && 'is-guess', !chord && 'is-empty'].filter(Boolean).join(' ');
  return (
    <article className={classes}>
      <h2 className={isNext ? 'chord-card-title' : 'sr-only'}>{title}</h2>
      {diagram}
      <div className="chord-card-text">
        {beat}
        <BigChord name={name} className="chord-card-name" />
        <p className="chord-card-hint">{hint ?? BLANK}</p>
      </div>
    </article>
  );
}
