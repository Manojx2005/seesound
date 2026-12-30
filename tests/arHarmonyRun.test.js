import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createHarmonyRun } from '../src/ar/harmonyRun.js';
import { median } from '../src/audio/loudness.js';
import { arStatusLine } from '../src/ar/arStatus.js';

function makeBeatAudio(sampleRate, seconds = 6) {
  const out = new Float32Array(Math.ceil(sampleRate * seconds));
  const beatLen = Math.round(sampleRate * 0.5); // 120 BPM
  for (let b = 0; b * beatLen < out.length; b += 1) {
    const start = b * beatLen;
    for (let i = 0; i < beatLen && start + i < out.length; i += 1) {
      const t = i / sampleRate;
      const env = Math.min(1, t / 0.005) * Math.exp(-t / 0.25);
      out[start + i] = (Math.sin(2 * Math.PI * 261.63 * t) + 0.6 * Math.sin(2 * Math.PI * 329.63 * t) + 0.5 * Math.sin(2 * Math.PI * 392 * t)) * 0.25 * env;
    }
  }
  return out;
}

describe('median', () => {
  it('returns null for empty or non-finite input and computes odd/even medians', () => {
    expect(median([])).toBeNull();
    expect(median([NaN, Infinity])).toBeNull();
    expect(median([9, 1, 5])).toBe(5);
    expect(median([10, 2, 8, 4])).toBe(6);
  });
});

describe('createHarmonyRun', () => {
  it('adds flashAt to beat events, tracks leadMs and processMs, and resets cleanly', () => {
    const sampleRate = 48000;
    let clock = 1000;
    const run = createHarmonyRun({ sampleRate, now: () => { clock += 0.5; return clock; } });
    const audio = makeBeatAudio(sampleRate, 6);
    const beats = [];
    for (let i = 0; i < audio.length; i += 2048) {
      const chunk = audio.subarray(i, i + 2048);
      const { events } = run.push(chunk, { presentAt: clock + 5 });
      for (const e of events) if (e.type === 'beat') beats.push(e);
    }
    expect(beats.length).toBeGreaterThan(0);
    expect(Number.isFinite(beats[0].flashAt)).toBe(true);
    const st = run.stats();
    expect(st.chunks).toBeGreaterThan(10);
    expect(st.processMs).toBeGreaterThan(0);
    expect(st.leadMs).not.toBeNull();
    expect(st.levelDb).toBeGreaterThan(-60);

    run.reset();
    expect(run.stats()).toEqual({ levelDb: -Infinity, processMs: 0, melodyMs: 0, chunks: 0, leadMs: null, isMusic: false, musicShares: { clear: 0, hold: 0 } });
  });

  it('judges a held chord to be music, and passes its chords and beats on', () => {
    const run = createHarmonyRun({ sampleRate: 48000 });
    const audio = makeBeatAudio(48000, 6);
    const types = new Set();
    let last = null;
    for (let i = 0; i < audio.length; i += 2048) {
      last = run.push(audio.subarray(i, i + 2048));
      last.events.forEach((e) => types.add(e.type));
    }
    expect(last.isMusic).toBe(true);
    expect(types.has('chord')).toBe(true);
    expect(run.stats().musicShares.clear).toBeGreaterThan(0.5);
  });

  it('drops the chords and beats of background noise, so noise never moves the cards or flashes the light', () => {
    const run = createHarmonyRun({ sampleRate: 48000 });
    let seed = 3;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 31 - 1; };
    const types = new Set();
    let last = null;
    for (let c = 0; c < 140; c += 1) { // about 6 s of loud noise with claps
      const chunk = Float32Array.from({ length: 2048 }, (_, i) => 0.1 * random() + (c % 12 === 0 && i < 400 ? 0.8 * random() : 0));
      last = run.push(chunk);
      last.events.forEach((e) => types.add(e.type));
    }
    expect(last.isSilent).toBe(false);
    expect(last.isMusic).toBe(false);
    expect(types.has('chord')).toBe(false);
    expect(types.has('beat')).toBe(false);
  });

  it('reports silence after 1 s of quiet audio and clears it on sound', () => {
    const run = createHarmonyRun({ sampleRate: 48000 });
    const quiet = new Float32Array(2048);
    let last = null;
    for (let i = 0; i < 25; i += 1) last = run.push(quiet);
    expect(last.isSilent).toBe(true);
    expect(last.levelDb).toBe(-Infinity);

    const loud = Float32Array.from({ length: 2048 }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 440 * i) / 48000));
    expect(run.push(loud).isSilent).toBe(false);
  });
});

describe('arStatusLine', () => {
  it('formats paused, demo and standard session states', () => {
    expect(arStatusLine({ status: 'paused', source: 'microphone' })).toEqual({ text: 'Paused while the page was hidden', tone: 'idle' });
    expect(arStatusLine({ status: 'listening', source: 'demo' })).toEqual({ text: 'Demo · C – Am – F – G', tone: 'live' });
    expect(arStatusLine({ status: 'idle', source: null }).tone).toBe('idle');
    expect(arStatusLine({ status: 'error', source: 'microphone', error: 'Mic blocked' })).toEqual({ text: 'Mic blocked', tone: 'error' });
  });
});

describe('AR bundle isolation guard', () => {
  const workers = {
    'usePlayerDetector.js': './detector.worker.js',
    'useFaces.js': './faceModel.js',
    'usePersonMask.js': './personMask.worker.js',
  };

  it('keeps workers confined to the three camera detectors in src/ar/', () => {
    const arDir = join(process.cwd(), 'src', 'ar');
    const files = readdirSync(arDir).filter((name) => /\.(js|jsx)$/.test(name));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = readFileSync(join(arDir, file), 'utf8');
      expect(text, file).not.toMatch(/\buseGenreListener\b|\bSharedArrayBuffer\b/);
      if (!(file in workers)) expect(text, file).not.toMatch(/\bnew\s+Worker\b/);
    }
  });

  it.each(Object.entries(workers))('%s starts only its designated worker', (hook, path) => {
    const text = readFileSync(join(process.cwd(), 'src', 'ar', hook), 'utf8');
    const workers = [...text.matchAll(/new\s+Worker\(new URL\('([^']+)'/g)].map((m) => m[1]);
    expect(workers).toEqual([path]);
  });
});
