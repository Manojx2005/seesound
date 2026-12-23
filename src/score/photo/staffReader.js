// Runs the reading model on the picture of one part's staves. The model writes the music down symbol by symbol.
// Weights: homr (github.com/liebharc/homr), CC BY-SA 4.0, after Polyphonic-TrOMR.
import { END, LIFTS, PITCHES, POSITIONS, RHYTHMS, SLURS } from './symbols.js';

const LONGEST = 608;
const LAYERS = 32; // key and value stores of the decoder's 8 layers, own and crossed
const HEADS = 8;
const HEAD_SIZE = 64;
const ANSWERS = Object.freeze(['out_rhythms', 'out_pitchs', 'out_lifts', 'out_positions', 'out_articulations', 'out_slurs']);
const LIGHT = Object.freeze({ mean: 0.7931, spread: 0.1738 }); // how the model's training pictures were scaled

function strongest({ data, dims }) {
  const size = dims.at(-1);
  const from = data.length - size;
  let best = 0;
  for (let i = 1; i < size; i += 1) if (data[from + i] > data[from + best]) best = i;
  return best;
}

/**
 * ort: the runtime. encoder, decoder: its sessions. Returns read(picture, onSymbol) → [{ rhythm, pitch, lift, position, slur }].
 * onSymbol(count) may return false to stop.
 */
export function createStaffReader({ ort, encoder, decoder }) {
  const word = (value) => new ort.Tensor('int64', BigInt64Array.of(BigInt(value)), [1, 1]);
  return async function read({ data, width, height }, onSymbol = null) {
    const input = Float32Array.from(data, (value) => (value / 255 - LIGHT.mean) / LIGHT.spread);
    const { output } = await encoder.run({ input: new ort.Tensor('float32', input, [1, 1, height, width]) });
    const size = output.dims[2];
    const brief = new ort.Tensor('float32', output.data.slice(0, size), [1, 1, size]); // enough once the stores are filled
    let stores = Object.fromEntries(Array.from({ length: LAYERS }, (_, i) => [`cache_in${i}`, new ort.Tensor('float32', new Float32Array(0), [1, HEADS, 0, HEAD_SIZE])]));
    let last = { rhythm: 1, pitch: 0, lift: 0, articulation: 0, slur: 0 };
    const symbols = [];
    let fetched; // which outputs to copy back: all at first
    for (let step = 0; step < LONGEST; step += 1) {
      const out = await decoder.run({
        rhythms: word(last.rhythm), pitchs: word(last.pitch), lifts: word(last.lift), articulations: word(last.articulation), slurs: word(last.slur),
        context: step === 0 ? output : brief, cache_len: new ort.Tensor('int64', BigInt64Array.of(BigInt(step)), [1]), ...stores,
      }, ...(fetched ? [fetched] : []));
      last = { rhythm: strongest(out.out_rhythms), pitch: strongest(out.out_pitchs), lift: strongest(out.out_lifts), articulation: strongest(out.out_articulations), slur: strongest(out.out_slurs) };
      if (last.rhythm === END) break;
      symbols.push({ rhythm: RHYTHMS[last.rhythm], pitch: PITCHES[last.pitch], lift: LIFTS[last.lift], slur: SLURS[last.slur], position: POSITIONS[strongest(out.out_positions)] });
      // What the decoder keeps of the picture (some 40 MB) never changes: only its memory of the symbols is copied each time.
      stores = { ...stores, ...Object.fromEntries(Array.from({ length: LAYERS }, (_, i) => [`cache_in${i}`, out[`cache_out${i}`]]).filter(([, store]) => store)) };
      fetched ??= [...ANSWERS, ...Array.from({ length: LAYERS }, (_, i) => `cache_out${i}`).filter((name) => out[name].dims[2] === 1)];
      if (onSymbol?.(symbols.length) === false) break;
    }
    return symbols;
  };
}
