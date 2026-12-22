/** Weights packed as int8 (base64) with one scale per row, as the scripts/ model tools write them: { rows, cols, scales, q, b }. */
export function decodePacked({ rows, cols, scales, q, b }) {
  const bytes = Int8Array.from(atob(q), (ch) => (ch.charCodeAt(0) << 24) >> 24);
  const weights = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) weights[r * cols + c] = bytes[r * cols + c] * scales[r];
  }
  return { rows, cols, weights, bias: Float32Array.from(b) };
}
