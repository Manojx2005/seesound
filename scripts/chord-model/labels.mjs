// Chord labels as the chord model's classes: 12 roots × (major, minor, diminished) and "no chord".
// Sevenths count as their triad (as the app shows them); sus, power chords and unknown labels are left out of training.
import { parseHarte } from '../../src/sound/harmony/harte.js';

export const FAMILIES = Object.freeze(['major', 'minor', 'dim']);
export const NO_CHORD = 36;
export const IGNORE = -1;
const FAMILY_OF = Object.freeze({ major: 0, 7: 0, maj7: 0, aug: 0, minor: 1, m7: 1, dim: 2 });

/** Class id for a Harte label: root * 3 + family, NO_CHORD for "N", IGNORE for "X" and chords outside the classes. */
export function classOf(label) {
  const text = String(label ?? '').trim();
  if (text === 'N') return NO_CHORD;
  const chord = parseHarte(text);
  const family = chord ? FAMILY_OF[chord.quality] : undefined;
  return family === undefined ? IGNORE : chord.root * 3 + family;
}

/** JAMS chord observations as [start, end, class] segments. */
export function jamsSegments(jams) {
  const chords = jams.annotations.find((a) => a.namespace === 'chord' || a.namespace === 'chord_harte');
  return (chords?.data ?? []).map(({ time, duration, value }) => [time, time + duration, classOf(value)]);
}

/**
 * McGill Billboard salami_chords.txt as { title, artist, duration, segments: [start, end, class] }.
 * Each timed line's bars share the time until the next line ("x3" after the bars repeats them); a bar's chords share
 * the bar evenly, "." repeats the chord before it; "silence" lines are no chord.
 */
export function billboardSong(text) {
  const header = Object.fromEntries([...text.matchAll(/^#\s*(\w+):\s*(.*)$/gm)].map((m) => [m[1], m[2].trim()]));
  const lines = text.split(/\r?\n/).filter((line) => /^\d/.test(line)).map((line) => {
    const tab = line.indexOf('\t');
    return { time: Number(line.slice(0, tab)), body: line.slice(tab + 1) };
  });
  const segments = [];
  let previous = 'N';
  lines.forEach(({ time, body }, i) => {
    const end = lines[i + 1]?.time;
    if (end === undefined || !(end > time)) return;
    const first = body.indexOf('|');
    const last = body.lastIndexOf('|');
    if (first < 0 || first === last) {
      if (/\bsilence\b/.test(body)) segments.push([time, end, NO_CHORD]);
      return;
    }
    const repeat = Number(/^\s*x(\d+)/.exec(body.slice(last + 1))?.[1] ?? 1);
    const bars = body.slice(first + 1, last).split('|').map((bar) => bar.trim().split(/\s+/).filter(Boolean));
    const all = Array.from({ length: repeat }, () => bars).flat();
    const barSeconds = (end - time) / all.length;
    all.forEach((bar, b) => {
      const beat = barSeconds / Math.max(1, bar.length);
      bar.forEach((symbol, k) => {
        const label = symbol === '.' ? previous : symbol;
        previous = label;
        const start = time + b * barSeconds + k * beat;
        segments.push([start, start + beat, classOf(label)]);
      });
    });
  });
  const endLine = lines.find(({ body }) => /^\s*end\b/.test(body));
  return { title: header.title ?? '', artist: header.artist ?? '', duration: endLine?.time ?? lines.at(-1)?.time ?? 0, segments };
}
