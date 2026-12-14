// Guitar capo transposition for the Learn tab: converts sounding concert chords and keys into
// fretted guitar shapes (sounding root - capo frets) while keeping live audio tracking in concert pitch.
import { useCallback, useState } from 'react';
import { PITCH_NAMES } from '../harmony/chroma.js';
import { harmonyColor } from '../harmony/colors.js';

export const CAPO_FRETS = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
const STORAGE_KEY = 'seesound.capo';

const wrap = (pc) => ((pc % 12) + 12) % 12;

export function clampCapo(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 11 ? n : 0;
}

function readStoredCapo() {
  try {
    return clampCapo(globalThis.window?.localStorage?.getItem(STORAGE_KEY));
  } catch {
    return 0;
  }
}

/** Shifts a sounding key by -capo semitones into the corresponding guitar shape key. */
export function transposeKey(key, capo = 0) {
  const shift = clampCapo(capo);
  if (!key || shift === 0) return key;
  const tonic = wrap(key.tonic - shift);
  return { ...key, tonic, label: `${PITCH_NAMES[tonic]} ${key.mode}` };
}

/** Shifts a sounding chord by -capo semitones into its guitar shape, attaching displayKey for spelling. */
export function transposeChord(chord, capo = 0, displayKey = null) {
  if (!chord) return null;
  const shift = clampCapo(capo);
  if (shift === 0 && !displayKey) return chord;
  const root = shift === 0 ? chord.root : wrap(chord.root - shift);
  return {
    ...chord,
    root,
    ...(shift > 0 ? { color: harmonyColor(root, chord.quality) } : {}),
    ...(displayKey ? { displayKey } : {}),
  };
}

/** Persisted capo setting (0 = concert pitch, 1..11 = capo fret) for the Learn tab. */
export function useCapoSetting(initial = null) {
  const [capo, setCapoState] = useState(() => (initial == null ? readStoredCapo() : clampCapo(initial)));
  const setCapo = useCallback((value) => {
    const next = clampCapo(value);
    setCapoState(next);
    try {
      if (next > 0) globalThis.window?.localStorage?.setItem(STORAGE_KEY, String(next));
      else globalThis.window?.localStorage?.removeItem(STORAGE_KEY);
    } catch {
      // Storage may be unavailable in private browsing.
    }
  }, []);
  return [capo, setCapo];
}
