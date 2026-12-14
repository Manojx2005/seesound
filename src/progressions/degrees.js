const DEGREES = 'ABCDEFGHIJKLMNOPQRSTUVWX';
export const UNKNOWN = '-';
export const wrapPitch = (pitch) => (pitch % 12 + 12) % 12;

/** One character per semitone and triad quality, relative to the tonic. */
export function encodeChord({ root, quality }, tonic = 0) {
  if (!Number.isInteger(root) || (quality !== 'major' && quality !== 'minor')) return UNKNOWN;
  return DEGREES[wrapPitch(root - tonic) * 2 + Number(quality === 'minor')];
}

export function decodeChord(degree, tonic = 0) {
  const index = degree?.length === 1 ? DEGREES.indexOf(degree) : -1;
  if (index < 0) return null;
  return { root: wrapPitch(tonic + Math.floor(index / 2)), quality: index % 2 ? 'minor' : 'major' };
}

export function progressionKey(degrees) {
  return Array.from(degrees, (_, index) => degrees.slice(index) + degrees.slice(0, index)).sort()[0];
}
