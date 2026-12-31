// A song of chords and a melody as a WAV file, which Chrome plays into the microphone over and over.
import { playNotes } from '../src/sound/eval/playedNotes.js';

const RATE = 48000;
const CHORDS = [[48, 55, 60, 64], [43, 55, 59, 62], [45, 57, 60, 64], [41, 53, 57, 60]];

export function songFile() {
  const sound = playNotes(Array.from({ length: 32 }, (_, i) => ({ at: i * 0.5, length: 0.48, midis: [...CHORDS[(i >> 2) % 4], 72 + [0, 4, 7, 5][i % 4]] })), RATE, 'piano');
  const file = Buffer.alloc(44 + sound.length * 2);
  file.write('RIFF', 0); file.writeUInt32LE(36 + sound.length * 2, 4); file.write('WAVEfmt ', 8); file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22);
  file.writeUInt32LE(RATE, 24); file.writeUInt32LE(RATE * 2, 28); file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34); file.write('data', 36); file.writeUInt32LE(sound.length * 2, 40);
  sound.forEach((value, i) => file.writeInt16LE(Math.max(-1, Math.min(1, value)) * 32000, 44 + i * 2));
  return file;
}
