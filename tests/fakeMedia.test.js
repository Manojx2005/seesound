import { describe, expect, it } from 'vitest';
import { encodeWav, encodeY4m, rgbaToI420, syntheticFrame } from '../scripts/lib/fakeMedia.js';

describe('fakeMedia', () => {
  it('encodes mono 16-bit PCM WAV with valid RIFF header and clamped samples', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 2.0, -2.0, Number.NaN]);
    const wav = encodeWav(samples, 48000);
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt32LE(24)).toBe(48000);
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40)).toBe(samples.length * 2);
    expect(wav.length).toBe(44 + samples.length * 2);
    expect(wav.readInt16LE(44)).toBe(0);
    expect(wav.readInt16LE(44 + 6)).toBe(32767);
    expect(wav.readInt16LE(44 + 8)).toBe(-32767);
    expect(wav.readInt16LE(44 + 10)).toBe(0);
  });

  it('converts RGBA to I420 and wraps frames into a YUV4MPEG2 stream', () => {
    const w = 16;
    const h = 12;
    const rgba = syntheticFrame(w, h);
    expect(rgba.length).toBe(w * h * 4);
    const i420 = rgbaToI420(rgba, w, h);
    expect(i420.length).toBe(w * h * 1.5);

    const y4m = encodeY4m(i420, w, h, 3);
    const expectedHeader = `YUV4MPEG2 W${w} H${h} F30:1 Ip A1:1 C420\n`;
    expect(y4m.toString('ascii', 0, expectedHeader.length)).toBe(expectedHeader);
    expect(y4m.length).toBe(expectedHeader.length + 3 * (6 + i420.length));
  });
});
