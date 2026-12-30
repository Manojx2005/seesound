import { useEffect, useRef, useState } from 'react';
import { colourOf, colourStyle, letterOf, syllableOf } from '../noteNames.js';
import { noteOf } from './draft.js';

const WHITE = [0, 2, 4, 5, 7, 9, 11];
const BLACK = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6]]; // [semitone, the white keys to its left]
const KEY_WIDTH = 42; // for a finger
const MOST_OCTAVES = 3;

/** How many octaves fit with keys wide enough for a finger. */
export function useOctaves() {
  const ref = useRef(null);
  const [octaves, setOctaves] = useState(1);
  useEffect(() => {
    if (!globalThis.ResizeObserver) return undefined;
    const observer = new ResizeObserver(([entry]) => setOctaves(Math.max(1, Math.min(MOST_OCTAVES, Math.floor((entry.contentRect.width / KEY_WIDTH - 1) / 7)))));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, octaves];
}

function Key({ midi, isFlat, isDown, isBlack = false, style, onKey }) {
  const note = noteOf(midi, isFlat);
  const named = { ...note, letter: 'CDEFGAB'[note.diatonic % 7], midi };
  return (
    <button type="button" className={isBlack ? 'write-key is-black' : 'write-key'} data-down={isDown} aria-label={`${letterOf(named)} ${syllableOf(named)}`} style={{ ...(isBlack ? { '--c': colourOf(named) } : colourStyle(named)), ...style }} onClick={() => onKey(note)}>
      <span>{letterOf(named)}</span>
    </button>
  );
}

/** A piano in the notes' colours, from the C at `lowest`. down: the pitches of the chosen note. */
export function WriteKeys({ innerRef, lowest, octaves, isFlat, down, onKey }) {
  const count = octaves * 7 + 1;
  const all = Array.from({ length: octaves }, (_, octave) => octave);
  const key = (midi, more) => <Key key={midi} midi={midi} isFlat={isFlat} isDown={down.includes(midi)} onKey={onKey} {...more} />;
  return (
    <div className="write-keys" ref={innerRef} style={{ '--keys': count }}>
      {all.flatMap((octave) => WHITE.map((semitone) => key(lowest + octave * 12 + semitone)))}
      {key(lowest + octaves * 12)}
      {all.flatMap((octave) => BLACK.map(([semitone, before]) => key(lowest + octave * 12 + semitone, { isBlack: true, style: { '--at': octave * 7 + before } })))}
    </div>
  );
}
