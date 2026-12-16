// Dump the chord model's input features for audio files, exactly as the app computes them (createHarmonyAnalysis).
//   node scripts/chord-features.mjs <out dir> <audio>...
// Writes <out dir>/<name>.f32: float32 frames × (SEMITONE_BINS + 1), 10 frames a second; frame i is at
// time (i + 1) * hop, where hop = <out dir>/<name>.json "hop" seconds (the analysis frame times are kept there).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { createHarmonyAnalysis } from '../src/sound/harmony/analysis.js';
import { SEMITONE_BINS } from '../src/sound/harmony/spectrum.js';

export const FEATURE_RATE = 22050; // the Learn tab decodes files at this rate
const CHUNK = 4096;

export function decode(path, rate = FEATURE_RATE) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4).slice();
}

/** { times, features: Float32Array(frames * (SEMITONE_BINS + 1)) } for mono samples. */
export function chordFeatures(samples, rate = FEATURE_RATE) {
  const analysis = createHarmonyAnalysis(rate);
  const frames = [];
  for (let start = 0; start < samples.length; start += CHUNK) frames.push(...analysis.push(samples.subarray(start, start + CHUNK)));
  const width = SEMITONE_BINS + 1;
  const features = new Float32Array(frames.length * width);
  frames.forEach((frame, i) => features.set(frame.pitchSpectrum, i * width));
  return { times: frames.map((frame) => frame.time), features, width };
}

async function main() {
  const [outDir, ...inputs] = process.argv.slice(2);
  if (!outDir || !inputs.length) throw new Error('usage: node scripts/chord-features.mjs <out dir> <audio>...');
  mkdirSync(outDir, { recursive: true });
  for (const input of inputs) {
    const name = basename(input, extname(input));
    const target = join(outDir, `${name}.f32`);
    if (existsSync(target)) continue;
    const { times, features, width } = chordFeatures(decode(input));
    writeFileSync(target, Buffer.from(features.buffer));
    writeFileSync(join(outDir, `${name}.json`), JSON.stringify({ source: input, width, frames: times.length, firstTime: times[0], hop: times.length > 1 ? times[1] - times[0] : 0.1 }));
    console.log(`${name}: ${times.length} frames`);
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('chord-features.mjs')) await main();
