// Runs the app's own models over OpenMIC-2018 clips and stores their outputs for fit.py.
// node scripts/instrument-model/extract.mjs <openmic folder> <out folder> <clean|phone> <clip list.txt> [device] [dtype]
// A line of the list is an OpenMIC key, or any audio file with its start in seconds: C:/music/song.mp3|40
// Out: <condition>.f32, one row per clip: 527 AudioSet logits, then 512 CLAP values. Stops and resumes safely.
import { spawn } from 'node:child_process';
import { appendFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AutoModelForAudioClassification, AutoProcessor, ClapAudioModelWithProjection } from '@huggingface/transformers';
import { modelInput } from '../../src/model/modelInput.js';

const AST_ID = 'Xenova/ast-finetuned-audioset-10-10-0.4593';
const CLAP_ID = 'Xenova/clap-htsat-unfused';
const RATE = 48000; // what a browser captures
const WINDOW_S = 6; // FAST_WINDOW_SECONDS in useGenreListener.js
const START_S = 2; // the middle of a 10 s clip
const AHEAD = 6; // clips decoded in advance
const ROW_BYTES = (527 + 512) * 4;
// The cheap-phone chain of eval/phone_sim.sh, without the round trip through AAC.
const PHONE = 'highpass=f=150:poles=2,acompressor=threshold=-30dB:ratio=8:attack=5:release=300:makeup=12dB,asoftclip=type=tanh:threshold=0.7,alimiter=limit=0.95';

const [root, out, condition, list, device = 'webgpu', dtype = 'q4f16'] = process.argv.slice(2);

function decode({ file, start }) {
  const filters = condition === 'phone' ? ['-af', PHONE] : [];
  return new Promise((resolve, reject) => {
    const run = spawn('ffmpeg', ['-loglevel', 'error', '-ss', String(start), '-t', String(WINDOW_S), '-i', file, '-ac', '1', '-ar', String(RATE), ...filters, '-f', 'f32le', '-']);
    const chunks = [];
    run.stdout.on('data', (chunk) => chunks.push(chunk));
    run.on('error', reject);
    run.on('close', (code) => {
      const bytes = Buffer.concat(chunks);
      if (code || !bytes.length) reject(new Error(`Could not decode ${file}`));
      else resolve(new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)));
    });
  });
}

const keys = (await readFile(list, 'utf8')).split(/\r?\n/).filter(Boolean);
const sourceOf = (line) => {
  const [file, start] = line.split('|');
  return start ? { file, start } : { file: join(root, 'audio', line.slice(0, 3), `${line}.ogg`), start: START_S };
};
const target = join(out, `${condition}.f32`);
await mkdir(out, { recursive: true });
const done = Math.floor((await stat(target).catch(() => ({ size: 0 }))).size / ROW_BYTES);
if (done === 0) await writeFile(target, '');

const [astProcessor, ast, clapProcessor, clap] = await Promise.all([
  AutoProcessor.from_pretrained(AST_ID),
  AutoModelForAudioClassification.from_pretrained(AST_ID, { device, dtype }),
  AutoProcessor.from_pretrained(CLAP_ID),
  ClapAudioModelWithProjection.from_pretrained(CLAP_ID, { dtype: 'q8', session_options: { intraOpNumThreads: 4, interOpNumThreads: 1 } }),
]);
await writeFile(join(out, 'labels.json'), JSON.stringify(Object.entries(ast.config.id2label).sort((a, b) => a[0] - b[0]).map(([, label]) => label)));

const queue = new Map();
const audioOf = (index) => {
  if (index < keys.length && !queue.has(index)) {
    queue.set(index, decode(sourceOf(keys[index])));
    queue.get(index).catch(() => {}); // reported when its turn comes
  }
  return queue.get(index);
};
const started = performance.now();
for (let i = done; i < keys.length; i += 1) {
  for (let ahead = 0; ahead <= AHEAD; ahead += 1) audioOf(i + ahead);
  const audio = await audioOf(i);
  queue.delete(i);
  const [{ logits }, { audio_embeds: embeds }] = await Promise.all([
    astProcessor(modelInput(audio, RATE, 16000).samples).then((input) => ast(input)),
    clapProcessor(modelInput(audio, RATE, 48000).samples).then((input) => clap(input)),
  ]);
  const row = Float32Array.from([...logits.data, ...embeds.data]);
  await appendFile(target, Buffer.from(row.buffer));
  if ((i + 1) % 100 === 0) process.stdout.write(`${condition} ${i + 1}/${keys.length} ${((performance.now() - started) / (i + 1 - done)).toFixed(0)} ms each\n`);
}
process.exit(0);
