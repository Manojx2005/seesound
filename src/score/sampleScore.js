// A tune to try the score check with, for someone without a score file: "Twinkle, Twinkle, Little Star" (traditional).
import { clefBase } from './musicxml.js';

const LETTERS = 'CDEFGAB';
const SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const BARS = ['C C G G', 'A A G2', 'F F E E', 'D D C2', 'G G F F', 'E E D2', 'G G F F', 'E E D2', 'C C G G', 'A A G2', 'F F E E', 'D D C2'];

export function sampleScore(title) {
  let beat = 0;
  const steps = BARS.flatMap((bar, measure) => bar.split(' ').map((word) => {
    const at = LETTERS.indexOf(word[0]);
    const beats = Number(word[1] ?? 1);
    const step = { beat, measure, notes: [{ midi: 60 + SEMITONES[at], diatonic: 28 + at, letter: word[0], alter: 0, staff: 0, beats }] };
    beat += beats;
    return step;
  }));
  return { title, parts: [{ name: null, clefs: [{ sign: 'G', base: clefBase('G') }], measures: BARS.map((_, i) => ({ beat: i * 4, label: String(i + 1) })), steps }] };
}
