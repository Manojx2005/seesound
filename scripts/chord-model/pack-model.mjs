// Pack a trained chord model (train.py's float JSON) for the app: weights as 8-bit integers with one scale per row,
// base64, so the bundle carries ~170 KB instead of ~1 MB. Biases stay as floats (they are few).
//   node scripts/chord-model/pack-model.mjs <model.json> [src/sound/harmony/chordModel.json]
import { readFileSync, writeFileSync } from 'node:fs';

/** One layer's float weight rows as { rows, cols, scales, q (base64 int8), b }. */
export function packLayer({ w, b }) {
  const rows = w.length;
  const cols = w[0].length;
  const q = new Int8Array(rows * cols);
  const scales = w.map((row, r) => {
    const max = Math.max(...row.map(Math.abs));
    const scale = max > 0 ? max / 127 : 1;
    row.forEach((value, c) => { q[r * cols + c] = Math.round(value / scale); });
    return Number(scale.toPrecision(6));
  });
  return { rows, cols, scales, q: Buffer.from(q.buffer).toString('base64'), b: b.map((v) => Number(v.toFixed(5))) };
}

export function packModel(doc) {
  return { ...doc, version: 2, layers: doc.layers.map(packLayer) };
}

if (process.argv[1]?.endsWith('pack-model.mjs')) {
  const [input, output = 'src/sound/harmony/chordModel.json'] = process.argv.slice(2);
  const packed = packModel(JSON.parse(readFileSync(input, 'utf8')));
  writeFileSync(output, JSON.stringify(packed));
  console.log(`${output}: ${(JSON.stringify(packed).length / 1024).toFixed(0)} KB`);
}
