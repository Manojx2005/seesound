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

  it('mutes what is heard of a file without silencing what is analysed', async () => {
    globalThis.AudioWorkletNode = vi.fn(function AudioWorkletNode() { return { port: {}, connect: vi.fn((dest) => dest) }; });
    const ctx = makeFakeContext();
    const speaker = { gain: { value: 1 }, connect: vi.fn() };
    const source = { connect: vi.fn(), disconnect: vi.fn() };
    ctx.createMediaElementSource = () => source;
    vi.stubGlobal('Audio', function Audio() { return { play: vi.fn().mockResolvedValue(undefined), pause: vi.fn(), addEventListener: vi.fn() }; });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    try {
      const engine = await createAudioEngine({ onChunk: vi.fn(), context: ctx });
      engine.setMuted(true); // nothing is open yet: nothing to mute
      ctx.createGain.mockReturnValue(speaker);
      await engine.useFile(new Blob([]));
      engine.setMuted(true);
      expect(speaker.gain.value).toBe(0);
      expect(source.connect).toHaveBeenCalledTimes(3); // and the recording's own tap: the analysis and the speaker, side by side
      engine.setMuted(false);
      expect(speaker.gain.value).toBe(1);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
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
