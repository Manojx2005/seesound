// The one low note behind a sound. A bass or cello string shows long rows of overtones, and a phone hears little else, so
// this asks which note explains the whole row best. Only for instruments that play one note at a time.
import { strengthOf } from './noteCheck.js';

const above = (harmonic) => 12 * Math.log2(harmonic);
const LOWEST = 26;
const HIGHEST = 62;
const LOW = 48; // from here up a note's own peak is heard
const TOP = 80; // higher up the overtones lie too close to tell notes apart
const LEAST_LEVEL = 0.05;
const LEAST_PEAKS = 3;
const NEAR = 0.35; // semitones
const NEARER = 0.2; // for the overtones after the twelfth, which lie closer together
const ROW = Array.from({ length: 12 }, (_, i) => i + 1);
const LAST = 20;
const BASS = 40; // below it a phone hears nothing of a note's first overtones
const SURE = 1.6; // of 2: all of the sound explained, and no gap in the row

function explains(midi, { pitch }) {
  const harmonic = Math.round(2 ** ((pitch - midi) / 12));
  return harmonic >= 1 && harmonic <= LAST && Math.abs(pitch - midi - above(harmonic)) <= (harmonic > ROW.length ? NEARER : NEAR);
}

/** { midi, score } of the likeliest note, or null. score: the share of the sound it explains, and of its row that is there. */
export function lowNote(peaks) {
  const heard = peaks.filter(({ level, pitch }) => level >= LEAST_LEVEL && pitch < TOP);
  if (heard.length < LEAST_PEAKS) return null;
  const pitches = heard.map(({ pitch }) => pitch);
  const [from, to] = [Math.min(...pitches) - 0.5, Math.max(...pitches) + 0.5];
  const weight = (list) => list.reduce((sum, { level }) => sum + Math.sqrt(level), 0);
  let best = null;
  for (let midi = LOWEST; midi <= HIGHEST; midi += 1) {
    const row = ROW.map((harmonic) => midi + above(harmonic)).filter((pitch) => pitch >= from && pitch <= to);
    if (row.length < 2) continue;
    const share = weight(heard.filter((peak) => explains(midi, peak))) / weight(heard);
    const score = share + row.filter((pitch) => pitches.some((other) => Math.abs(other - pitch) <= NEAR)).length / row.length;
    if (!best || score > best.score) best = { midi, score };
  }
  return best;
}

/** The peaks of a frame, with a low note as one peak of its own. What is low and unclear is the room's rumble or an attack: silence. */
export function clearLow(peaks) {
  const found = lowNote(peaks);
  if (!found || found.midi >= LOW) return peaks;
  if (found.score < SURE) return [];
  // How strong it is tells a note played again, so it is measured as for any other note where that can be heard.
  const amplitude = found.midi < BASS ? peaks.reduce((sum, peak) => sum + peak.amplitude, 0) : strengthOf(peaks, found.midi);
  return [{ pitch: found.midi, level: 1, amplitude }];
}
