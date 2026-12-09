import { expect, it } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeWav } from '../src/song/wav.js';
import { decodeCorpusWav, readNoteCorpus } from '../scripts/lib/noteCorpus.js';

it('reads local 48 kHz corpus PCM, averaging stereo channels', () => {
  const wav = Buffer.from(encodeWav([.5, -.5, .25, .25], 48000));
  expect([...decodeCorpusWav(wav)]).toEqual([expect.closeTo(.5, 3), -.5, expect.closeTo(.25, 3), expect.closeTo(.25, 3)]);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(48000 * 4, 28);
  wav.writeUInt16LE(4, 32);
  expect([...decodeCorpusWav(wav)]).toEqual([expect.closeTo(0, 3), expect.closeTo(.25, 3)]);
  expect(() => decodeCorpusWav(wav.subarray(0, -1))).toThrow('Truncated WAV');
  expect(() => decodeCorpusWav(Buffer.from(encodeWav([0], 44100)))).toThrow('48000 Hz');
  expect(() => decodeCorpusWav(Buffer.from('not a wav'))).toThrow('RIFF');
});

it('loads the corpus next to its manifest and rejects a MIDI-only manifest', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'seesound-note-corpus-'));
  const manifest = join(directory, 'manifest.json');
  const clip = { id: 'example', wav: 'example.wav', notes: [], seconds: .0000625 };
  try {
    await writeFile(join(directory, clip.wav), encodeWav([0, .5, 0], 48000));
    await writeFile(manifest, JSON.stringify({ clips: [clip], rendered: false }));
    await expect(readNoteCorpus(manifest)).rejects.toThrow('rendered');
    await writeFile(manifest, JSON.stringify({ clips: [clip], rendered: true }));
    const [loaded] = await readNoteCorpus(manifest);
    expect(loaded).toMatchObject(clip);
    expect(loaded.samples.length).toBe(3);
  } finally {
    await rm(directory, { recursive: true });
  }
});
