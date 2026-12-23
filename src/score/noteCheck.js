// Compares the sound with the notes the score asks for. Knowing what should sound makes this far surer than writing down
// whatever is heard: it only asks "are these notes here, and is anything else?"
const TOLERANCE = 0.45; // semitones
const HARMONICS = 12;
const HIGHEST_NOTE = 88; // of a guitar: a low string's peaks above it are its overtones, however many
const HIGH_HARMONICS = 40;
const PRESENT_LEVEL = 0.1;
const LOW_PITCH = 60; // below about middle C a phone hears little of the note itself, only what stands above it
const OVERTONE_LEVEL = 0.05;
const STRANGE_LEVEL = 0.3; // of the strongest peak: weaker strangers are resonance and noise

const above = (harmonic) => 12 * Math.log2(harmonic);
const isAt = (peak, pitch) => Math.abs(peak.pitch - pitch) <= TOLERANCE;
const levelAt = (peaks, pitch) => peaks.reduce((max, peak) => (isAt(peak, pitch) ? Math.max(max, peak.level) : max), 0);

/**
 * Whether the note itself sounds: its own peak, or for a low note the overtones only it would have. `ringing`: notes played
 * just before, whose overtones prove nothing. low: the pitch below which overtones are enough.
 */
export function isPresent(peaks, midi, ringing = [], low = LOW_PITCH) {
  if (levelAt(peaks, midi) >= PRESENT_LEVEL) return true;
  if (midi >= low) return false;
  const overtones = [2, 3, 4, 5, 6].filter((harmonic) => levelAt(peaks, midi + above(harmonic)) >= OVERTONE_LEVEL);
  const others = ringing.filter((other) => other !== midi);
  const isOwn = (harmonic) => overtones.includes(harmonic) && !isExplained({ pitch: midi + above(harmonic) }, others);
  if (overtones.length >= 3 && (isOwn(3) || isOwn(5))) return true;
  // Quick notes ring over each other: with the others' sound covering those two, the whole row of overtones has to be there.
  return [2, 3, 4, 5].every((harmonic) => overtones.includes(harmonic)) && isOwn(2) && isOwn(4);
}

/** How strongly a note sounds, to notice it being played again. */
export function strengthOf(peaks, midi) {
  return [1, 2, 3].reduce((sum, harmonic) => sum + peaks.reduce((max, peak) => (isAt(peak, midi + above(harmonic)) ? Math.max(max, peak.amplitude) : max), 0), 0);
}

const isExplained = (peak, notes) => notes.some((midi) => {
  const harmonic = Math.round(2 ** ((peak.pitch - midi) / 12));
  return harmonic >= 1 && harmonic <= (peak.pitch > HIGHEST_NOTE ? HIGH_HARMONICS : HARMONICS) && isAt(peak, midi + above(harmonic));
});

const OWN_LEVEL = 0.1;

/** The peaks that are notes of their own, low to high: what a lower note's overtones explain is left out. */
export function ownNotes(peaks) {
  const own = [];
  const roots = [];
  peaks.filter(({ level }) => level >= OWN_LEVEL).toSorted((a, b) => a.pitch - b.pitch).forEach((peak) => {
    if (isExplained(peak, roots)) return;
    own.push(peak);
    roots.push(peak.pitch);
  });
  return own;
}

/** The note behind the peaks that `notes` do not explain, or null. */
export function strangeNote(peaks, notes) {
  const strange = peaks.filter((peak) => peak.level >= STRANGE_LEVEL && !isExplained(peak, notes));
  if (!strange.length) return null;
  const lowest = strange[0].pitch;
  // A low note whose own sound the microphone lost: its second or third overtone comes first.
  for (const [first, others] of [[2, [3, 5]], [3, [2, 4]]]) {
    const root = lowest - above(first);
    if (root < LOW_PITCH && others.some((harmonic) => levelAt(peaks, root + above(harmonic)) >= STRANGE_LEVEL)) return Math.round(root);
  }
  return Math.round(lowest);
}

/** The share of what sounds that `notes` explain, 0 to 1. */
export function soundShare(peaks, notes) {
  const sum = (list) => list.reduce((total, { level }) => total + level, 0);
  return peaks.length ? sum(peaks.filter((peak) => isExplained(peak, notes))) / sum(peaks) : 0;
}

/** What sounds besides `notes`. */
export const unexplained = (peaks, notes) => (notes.length ? peaks.filter((peak) => !isExplained(peak, notes)) : peaks);
