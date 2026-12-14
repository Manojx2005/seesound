import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAudioEngine } from '../src/audio/audioEngine.js';

function makeFakeContext(sampleRate = 48000) {
  const gain = { gain: { value: 1 }, connect: vi.fn() };
  return {
    sampleRate,
    currentTime: 0,
    destination: { id: 'dest' },
    audioWorklet: { addModule: vi.fn().mockResolvedValue(undefined) },
    createGain: vi.fn(() => gain),
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  };
}

describe('createAudioEngine context option', () => {
  const origWorklet = globalThis.AudioWorkletNode;
  const origAudioContext = globalThis.AudioContext;

  afterEach(() => {
    globalThis.AudioWorkletNode = origWorklet;
    globalThis.AudioContext = origAudioContext;
  });

  it('reuses a caller-supplied AudioContext and returns it on the engine', async () => {
    const fakeNode = { port: { onmessage: null }, connect: vi.fn((dest) => dest) };
    globalThis.AudioWorkletNode = vi.fn(function AudioWorkletNode() { return fakeNode; });
    const ctx = makeFakeContext(44100);

    const engine = await createAudioEngine({ onChunk: vi.fn(), context: ctx });
    expect(engine.context).toBe(ctx);
    expect(engine.sampleRate).toBe(44100);
    expect(ctx.audioWorklet.addModule).toHaveBeenCalledTimes(1);
    await engine.close();
    expect(ctx.close).toHaveBeenCalledTimes(1);
  });

  it('creates a new AudioContext when none is supplied', async () => {
    const fakeNode = { port: { onmessage: null }, connect: vi.fn((dest) => dest) };
    const created = makeFakeContext(48000);
    globalThis.AudioWorkletNode = vi.fn(function AudioWorkletNode() { return fakeNode; });
    globalThis.AudioContext = vi.fn(function AudioContext() { return created; });

    const engine = await createAudioEngine({ onChunk: vi.fn() });
    expect(globalThis.AudioContext).toHaveBeenCalledTimes(1);
    expect(engine.context).toBe(created);
  });
});
