import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const RATE = 48000;

export function decodeCorpusWav(buffer) {
  if (buffer.length < 12 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Expected a RIFF WAV file');
  }
  let format;
  let samples;
  for (let start = 12; start + 8 <= buffer.length;) {
    const id = buffer.toString('ascii', start, start + 4);
    const size = buffer.readUInt32LE(start + 4);
    const end = start + 8 + size;
    if (end > buffer.length) throw new Error('Truncated WAV chunk ' + id);
    if (id === 'fmt ') format = buffer.subarray(start + 8, end);
    if (id === 'data') samples = buffer.subarray(start + 8, end);
    start = end + (size % 2);
  }
  if (!format || format.length < 16 || !samples?.length || format.readUInt16LE(0) !== 1
      || format.readUInt32LE(4) !== RATE || format.readUInt16LE(14) !== 16) {
    throw new Error('Expected signed 16-bit PCM at 48000 Hz');
  }
  const channels = format.readUInt16LE(2);
  const stride = channels * 2;
  if ((channels !== 1 && channels !== 2) || samples.length % stride) throw new Error('Expected mono or stereo PCM frames');
  return Float32Array.from({ length: samples.length / stride }, (_, index) => {
    const position = index * stride;
    const left = samples.readInt16LE(position);
    return (channels === 1 ? left : (left + samples.readInt16LE(position + 2)) / 2) / 32768;
  });
}

export async function readNoteCorpus(path) {
  return (await readRecordingCorpus(path)).clips;
}

export async function readRecordingCorpus(path) {
  const { clips, rendered, corpus } = JSON.parse(await readFile(path, 'utf8'));
  if (!rendered || !Array.isArray(clips) || !clips.length) throw new Error('Use a rendered note corpus manifest');
  const recordings = await Promise.all(clips.map(async (clip) => ({
    ...clip, samples: decodeCorpusWav(await readFile(resolve(dirname(path), clip.wav))),
  })));
  return { clips: recordings, corpus: corpus ?? 'local annotated recordings' };
}
