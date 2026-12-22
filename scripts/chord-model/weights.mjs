// The chord model's weights as plain rows or as one flat array, so training can start from the shipped model and
// go back to the format pack-model.mjs packs. Never writes the shipped file.
import { decodePacked } from '../../src/sound/packedLayer.js';

/** A packed or float model document as float rows: the format train.py exports and pack-model.mjs reads. */
export function unpackModel(doc) {
  const layers = doc.layers.map((layer) => {
    if (!layer.q) return layer;
    const { rows, cols, weights, bias } = decodePacked(layer);
    return { w: Array.from({ length: rows }, (_, r) => [...weights.subarray(r * cols, (r + 1) * cols)]), b: [...bias] };
  });
  return { ...doc, version: 1, layers };
}

/** Sizes and offsets of each layer in a flat parameter array: weights (row by row), then biases. */
export function layoutOf(doc) {
  let offset = 0;
  const layers = doc.layers.map((layer) => {
    const rows = layer.rows ?? layer.w.length;
    const cols = layer.cols ?? layer.w[0].length;
    const at = { rows, cols, w: offset, b: offset + rows * cols };
    offset = at.b + rows;
    return at;
  });
  return { window: doc.window, layers, size: offset };
}

export function flatten(doc, out = new Float32Array(layoutOf(doc).size)) {
  const { layers } = unpackModel(doc);
  layoutOf(doc).layers.forEach(({ cols, w, b }, i) => {
    layers[i].w.forEach((row, r) => out.set(row, w + r * cols));
    out.set(layers[i].b, b);
  });
  return out;
}

export function unflatten(flat, doc) {
  const layers = layoutOf(doc).layers.map(({ rows, cols, w, b }) => ({
    w: Array.from({ length: rows }, (_, r) => [...flat.subarray(w + r * cols, w + (r + 1) * cols)]), b: [...flat.subarray(b, b + rows)],
  }));
  return { ...doc, version: 1, layers };
}

/** Between two models: 0 = `from`, 1 = `to`. A small step away from the shipped model forgets less. */
export function blend(from, to, alpha) {
  const a = flatten(from);
  const b = flatten(to);
  return unflatten(a.map((value, i) => value + alpha * (b[i] - value)), from);
}
