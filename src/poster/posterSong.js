// A saved song as its posters read it: the chords over time, the key and how loud each moment is. Pure.
import { harmonyColor } from '../harmony/colors.js';
import { parseKeyLabel, shortName } from '../harmony/theory.js';

export const LOUD_POINTS = 64;
const STEADY = 0.5; // songs added before loudness was saved

/** How loud a recording is, start to end, as LOUD_POINTS values from 0 to 1 (1 = its own loudest part). */
export function loudnessCurve(samples, points = LOUD_POINTS) {
  const size = samples.length / points;
  const rms = Array.from({ length: points }, (_, i) => {
    const [from, to] = [Math.floor(i * size), Math.floor((i + 1) * size)];
    let sum = 0;
    for (let k = from; k < to; k += 1) sum += samples[k] * samples[k];
    return Math.sqrt(sum / Math.max(1, to - from));
  });
  const top = Math.max(...rms);
  return rms.map((value) => (top > 0 ? Math.round((value / top) * 1000) / 1000 : 0));
}

function loudAt(curve) {
  if (!curve?.length) return () => STEADY;
  return (u) => {
    const at = Math.max(0, Math.min(1, u)) * (curve.length - 1);
    const i = Math.min(curve.length - 2, Math.floor(at));
    return curve[i] + (curve[i + 1] - curve[i]) * (at - i);
  };
}

/** Neighbouring repeats of a chord become one, as long as both. from, to: where it plays in the song, 0 to 1. */
function joinChords(stripe) {
  const total = stripe.reduce((sum, { length }) => sum + length, 0) || 1;
  let at = 0;
  return stripe.reduce((chords, { root, quality, length }) => {
    const from = at / total;
    at += length;
    const last = chords.at(-1);
    if (last?.root === root && last.quality === quality) return [...chords.slice(0, -1), { ...last, to: at / total }];
    return [...chords, { root, quality, from, to: at / total, color: harmonyColor(root, quality), name: shortName({ root, quality }) }];
  }, []);
}

/**
 * @param song one entry of useLibrary().songs, with at least one chord
 * @param version another version of its posters. The composition comes from the id alone: chords and names may still change.
 */
export function posterSong(song, version = 0) {
  const chords = joinChords(song.stripe);
  const key = parseKeyLabel(song.keyLabel ?? '');
  const isMinor = key ? key.mode === 'minor' : chords[0].quality === 'minor';
  return { id: song.id ?? song.title ?? '', version, title: song.title, artist: song.artist || '', chords, isMinor, tonic: key?.tonic ?? chords[0].root, loud: loudAt(song.loudness) };
}

/** Up to `count` chords spread over the whole song, never the same one twice in a row. */
export function spreadChords(chords, count) {
  if (chords.length <= count) return chords;
  const picked = Array.from({ length: count }, (_, i) => chords.find(({ to }) => to > (i + 0.5) / count) ?? chords.at(-1));
  return picked.filter((chord, i) => i === 0 || chord.name !== picked[i - 1].name);
}

/** The chords heard for longest, for the poster's legend. */
export function mainChords(chords, count = 6) {
  const time = new Map();
  chords.forEach((chord) => time.set(chord.name, { chord, share: (time.get(chord.name)?.share ?? 0) + chord.to - chord.from }));
  return [...time.values()].sort((a, b) => b.share - a.share).slice(0, count).map(({ chord }) => chord);
}
