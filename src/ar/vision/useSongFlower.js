import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flowerOf, flowerShape } from '../../garden/flower.js';
import { MIN_KEEP_S, addChanges, newTake, takeSong } from '../../heard/take.js';
import { createSongGrowth } from './songGrowth.js';

let songs = 0;
const begin = (lastId = 0) => {
  const now = Date.now();
  songs += 1;
  return newTake(`flower-${now}-${songs}`, now, lastId);
};

/** The flower of a take, or null while the song is too short to have one. */
export function flowerFrom(take, title = null) {
  const song = takeSong(take);
  return song && song.durationS >= MIN_KEEP_S ? flowerOf(song, title) : null;
}

/**
 * Follows the song in the air for the looks that grow with it.
 * title: of the file being played, else null. isOn: music, short pauses included. When it comes back on after a real break, that is the next song.
 * Returns what the canvas draws from (`growth`, `shape`) and `flower`: the song's own, once it has been heard long
 * enough. After the song it stays until the next one begins.
 */
export function useSongFlower({ harmony, melody, isOn, title = null }) {
  const [growth] = useState(createSongGrowth);
  const [take, setTake] = useState(begin);
  const wasOn = useRef(isOn);
  const lastId = harmony.changes.at(-1)?.id ?? 0;
  const restart = useCallback((from) => { growth.reset(); setTake(begin(from)); }, [growth]);

  // Another source starts with an empty history.
  const isEmpty = harmony.changes.length === 0;
  useEffect(() => { if (isEmpty) restart(0); }, [isEmpty, restart]);
  useEffect(() => {
    if (isOn && !wasOn.current && !isEmpty) restart(Math.max(0, lastId - 1)); // the chord that began it belongs to it
    wasOn.current = isOn;
  }, [isOn]); // eslint-disable-line react-hooks/exhaustive-deps -- only the end of a break starts a song
  useEffect(() => { setTake((current) => addChanges(current, harmony.changes, harmony.key?.label)); }, [harmony.changes]); // eslint-disable-line react-hooks/exhaustive-deps -- the key is read when a chord arrives

  const chord = harmony.changes.at(-1) ?? null;
  useEffect(() => { growth.hear(chord, melody); }, [growth, chord, melody, take.id]);
  const beat = harmony.beats.at(-1) ?? null;
  useEffect(() => { if (beat) growth.beat(beat.flashAt, harmony.bpm, performance.now()); }, [growth, beat]); // eslint-disable-line react-hooks/exhaustive-deps -- once a beat

  const shape = useMemo(() => flowerShape(title ?? take.id), [title, take.id]);
  const flower = useMemo(() => flowerFrom(take, title), [take, title]);
  return { growth, shape, flower };
}
