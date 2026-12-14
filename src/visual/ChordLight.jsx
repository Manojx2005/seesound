// Light effects that follow the harmony, not just the beat:
//  - ChordGlow: the frame glows in the key's colour (home) with the current chord's colour inside it.
//    The further the chord pulls from home (tonic → subdominant → dominant), the tighter and brighter it gets.
//  - ChordBloom: a ring of the new colour opens out when the chord changes.
import { harmonyColor } from '../harmony/colors.js';
import { chordRole } from '../harmony/theory.js';

const RESTING_TENSION = 0.3; // when the function is unknown (no key yet)

/** CSS variables for the glow; exported so the mapping can be tested without rendering. */
export function glowStyle(change, key) {
  const role = chordRole(change, key);
  const tension = role?.tension ?? RESTING_TENSION;
  return {
    '--key': key ? harmonyColor(key.tonic, key.mode) : 'transparent',
    '--chord': change ? harmonyColor(change.root, change.quality) : 'transparent',
    '--tension': tension.toFixed(2),
    isTense: role?.function === 'dominant',
  };
}

export function ChordGlow({ change, musicalKey }) {
  const { isTense, ...style } = glowStyle(change, musicalKey);
  return <div className={`chord-glow${isTense ? ' is-tense' : ''}`} style={style} aria-hidden="true" />;
}

/** Keyed by the change, so each new chord restarts the ring. */
export function ChordBloom({ change }) {
  if (!change) return null;
  return <div key={change.id} className="chord-bloom" style={{ '--c': harmonyColor(change.root, change.quality) }} aria-hidden="true" />;
}
