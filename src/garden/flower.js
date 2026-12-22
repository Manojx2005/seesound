// The flower a song leaves behind: a few numbers, drawn by the same shader that grew it in the camera. Pure.

const SHAPES = [0, 0.35, 0.6, 1]; // from round petals to pointed ones
const PETALS = [5, 6, 7, 8];
const LEAST_SHARE = 0.04; // a chord heard for less of the song than this is passing

function hashOf(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15; // spread: ids differ only in their last digits
  h = Math.imul(h, 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

/** The shape a flower gets from a text: the same text, the same flower. */
export function flowerShape(text) {
  const h = hashOf(text);
  return { petals: PETALS[h % PETALS.length], point: SHAPES[(h >>> 4) % SHAPES.length], seed: (h >>> 8) % 100 };
}

/** The two notes a song spends most time on: the heart of the flower, then its edge. */
export function flowerColours(stripe) {
  const time = Array(12).fill(0);
  stripe.forEach(({ root, length }) => { time[root] += length; });
  const total = time.reduce((sum, v) => sum + v, 0);
  const order = time.map((v, pc) => ({ v, pc })).filter(({ v }) => v > total * LEAST_SHARE).sort((a, b) => b.v - a.v);
  const heart = order[0]?.pc ?? 0;
  return [heart, order[1]?.pc ?? (heart + 7) % 12];
}

/**
 * A song grows the same flower every time: its shape comes from its title when that is known (a file), otherwise from
 * its two main notes and whether the first is mostly heard as minor.
 * @param {{ id: string, addedAt: number, stripe: { root: number, quality?: string, length: number }[] }} song
 */
export function flowerOf({ id, addedAt, stripe }, title = null) {
  const [heart, edge] = flowerColours(stripe);
  const minor = stripe.reduce((sum, { root, quality, length }) => (root === heart ? sum + (/^min/.test(quality ?? '') ? length : -length) : sum), 0) > 0;
  return { id, addedAt, name: title, heart, edge, ...flowerShape(title ?? `${heart}-${edge}-${minor ? 'minor' : 'major'}`) };
}
