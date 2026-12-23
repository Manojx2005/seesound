const unpacked = new WeakMap(); // unpacking takes long enough to be seen as a stutter, and the weights never change

/**
 * Weights packed as int8 (base64) with one scale per row, as the scripts/ model tools write them: { rows, cols, scales, q, b }.
 * Every caller gets the same arrays: read them only.
 */
export function decodePacked(layer) {
  const known = unpacked.get(layer);
  if (known) return known;
  const { rows, cols, scales, q, b } = layer;
  const bytes = atob(q);
  const weights = new Float32Array(rows * cols);
  for (let r = 0, i = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1, i += 1) weights[i] = ((bytes.charCodeAt(i) << 24) >> 24) * scales[r];
  }
  const decoded = { rows, cols, weights, bias: Float32Array.from(b) };
  unpacked.set(layer, decoded);
  return decoded;
}
