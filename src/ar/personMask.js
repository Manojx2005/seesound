// The outline of the people in view, so the ribbons can pass behind them. The model sees 256 × 256 pictures and only
// finds people who fill a good part of one, so each pass reads the whole view and one closer section in turn.

/** Side of the model's input and output, and of the finished mask. */
export const MASK_SIDE = 256;
const SECTIONS = 3; // closer, overlapping looks along the view's long side
const GRID_FROM = 0.55; // tablets and computers: less stretched views, read as a 2 × 2 grid to get close enough

/** The parts of the view to read, as 0–1 [x, y, w, h]: first the whole view, then square-ish sections along it. */
export function maskSections(width, height) {
  const isWide = width >= height;
  const share = Math.min(1, Math.min(width, height) / Math.max(width, height));
  if (share > GRID_FROM) return [[0, 0, 1, 1], ...[[0, 0], [0.4, 0], [0, 0.4], [0.4, 0.4]].map(([x, y]) => [x, y, 0.6, 0.6])];
  const step = (1 - share) / (SECTIONS - 1);
  const sections = Array.from({ length: SECTIONS }, (_, i) => (isWide ? [i * step, 0, share, 1] : [0, i * step, 1, share]));
  return [[0, 0, 1, 1], ...sections];
}

/**
 * One mask for the whole view: at each point, the surest answer of the sections that saw it.
 * @param {{ rect: number[], mask: Uint8Array|null }[]} layers masks of MASK_SIDE² with 255 = person
 * @returns {Uint8Array} MASK_SIDE², stretched over the view
 */
export function mergeMasks(layers) {
  const merged = new Uint8Array(MASK_SIDE * MASK_SIDE);
  for (const { rect: [x, y, w, h], mask } of layers) {
    if (!mask) continue;
    const at = (i, from, size) => Math.floor(((i + 0.5) / MASK_SIDE - from) / size * MASK_SIDE);
    const columns = Array.from({ length: MASK_SIDE }, (_, i) => at(i, x, w));
    for (let row = 0; row < MASK_SIDE; row += 1) {
      const sourceRow = at(row, y, h);
      if (sourceRow < 0 || sourceRow >= MASK_SIDE) continue;
      for (let column = 0; column < MASK_SIDE; column += 1) {
        const sourceColumn = columns[column];
        if (sourceColumn < 0 || sourceColumn >= MASK_SIDE) continue;
        const value = mask[sourceRow * MASK_SIDE + sourceColumn];
        if (value > merged[row * MASK_SIDE + column]) merged[row * MASK_SIDE + column] = value;
      }
    }
  }
  return merged;
}

/** RGBA pixels → the model's input: three colour planes, 0–1. */
export function toPlanes(pixels) {
  const count = MASK_SIDE * MASK_SIDE;
  const planes = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    for (let channel = 0; channel < 3; channel += 1) planes[channel * count + i] = pixels[i * 4 + channel] / 255;
  }
  return planes;
}

/** The model's 0–1 answer → bytes for a texture. */
export const toBytes = (alphas) => Uint8Array.from(alphas, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255));
