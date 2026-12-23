// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drawScene, growTrail, TRAIL_POINTS } from '../src/games/glider/drawScene.js';
import { levelAt, newGame, stepGame } from '../src/games/glider/rules.js';
import { NEW_VOICE, hearVoice, midiOf, voicePitch } from '../src/games/glider/voice.js';
import { SEESOUND } from '../src/harmony/colors.js';

const mic = vi.hoisted(() => ({ onChunk: null, fail: null, stop: null }));
vi.mock('../src/audio/audioEngine.js', () => ({
  createAudioEngine: vi.fn(async ({ onChunk }) => {
    mic.onChunk = onChunk;
    return { useMicrophone: async () => { if (mic.fail) throw mic.fail; }, stop: mic.stop, close: async () => {} };
  }),
}));
const { Glider } = await import('../src/games/glider/Glider.jsx');

const RATE = 48000;
/** A voice: overtones that fall off, optionally without its deepest part (a phone microphone) and with noise. */
const sing = (hz, { from = 1, noise = 0, level = 0.1, length = 4096 } = {}) => {
  let seed = 7;
  return Float32Array.from({ length }, (_, i) => {
    seed = (seed * 16807) % 2147483647;
    let sum = noise * (seed / 1073741823 - 1);
    for (let k = from; k <= 8; k += 1) sum += (level / k) * Math.sin((2 * Math.PI * hz * k * i) / RATE);
    return sum;
  });
};

describe('voicePitch', () => {
  it.each([90, 130, 220, 440, 700])('hears %i Hz to within a third of a semitone', (hz) => {
    expect(Math.abs(midiOf(voicePitch(sing(hz), RATE)) - midiOf(hz))).toBeLessThan(0.35);
  });
  it('hears a low voice through a microphone that loses its deepest part, with noise', () => {
    expect(Math.abs(midiOf(voicePitch(sing(110, { from: 2, noise: 0.01 }), RATE)) - midiOf(110))).toBeLessThan(0.5);
  });
  it('hears nothing in silence, noise or too short a sound', () => {
    expect(voicePitch(new Float32Array(4096), RATE)).toBeNull();
    expect(voicePitch(sing(200, { level: 0, noise: 0.1 }), RATE)).toBeNull();
    expect(voicePitch(sing(200, { length: 500 }), RATE)).toBeNull();
  });
});

describe('hearVoice', () => {
  const learn = (hz) => Array.from({ length: 16 }).reduce((voice) => hearVoice(voice, hz), NEW_VOICE);
  it('learns the middle of each voice, so everyone can reach the top and the bottom', () => {
    for (const hz of [110, 260]) {
      const voice = learn(hz);
      expect(voice.centre).toBeCloseTo(midiOf(hz));
      const at = (steps) => [1, 2, 3, 4, 5].reduce((v) => hearVoice(v, hz * 2 ** (steps / 12)), voice).height;
      expect(at(0)).toBeCloseTo(0.5);
      expect(at(6)).toBeGreaterThan(0.7);
      expect(at(10)).toBeCloseTo(1);
      expect(at(-9)).toBe(0);
    }
  });
  it('holds still through the small shakes of a held note, and follows a real move', () => {
    const at = (voice, steps) => hearVoice(voice, 220 * 2 ** (steps / 12));
    const shaky = [0.8, -0.7, 0.9, -0.9, 0.6, -0.8, 0.9].reduce(at, learn(220));
    expect(shaky.height).toBe(0.5);
    expect([4, 4, 4, 4, 4].reduce(at, shaky).height).toBeGreaterThan(0.6);
  });
  it('is not thrown by one wrong octave, and says when the voice stops', () => {
    const voice = [220, 220, 440].reduce(hearVoice, learn(220));
    expect(voice.height).toBeCloseTo(0.5);
    expect(hearVoice(voice, null)).toMatchObject({ height: null, midi: null });
  });
});

describe('the rules', () => {
  const seeded = () => { let s = 5; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
  const play = (steer, { aspect = 0.46, seconds = 120 } = {}) => {
    const random = seeded();
    let game = newGame(0.27 * aspect);
    for (let i = 0; i < seconds * 60 && !game.isOver; i += 1) game = stepGame(game, { seconds: 1 / 60, height: steer(game), aspect, random });
    return game;
  };
  const toNextGap = (game) => { const next = game.gates.find((gate) => !gate.isPassed); return next ? (next.gap - 0.1) / 0.8 : 0.5; };

  it.each([0.46, 2.2])('can be flown for a long time by a steady voice (screen %f wide)', (aspect) => {
    const game = play(toNextGap, { aspect });
    expect(game.isOver).toBe(false);
    expect(game.score).toBeGreaterThan(40);
  });
  it('forgives two touches, one gate at a time, and ends at the third', () => {
    const lives = [];
    const game = play((now) => { lives.push(now.lives); return 1; });
    expect([...new Set(lives)]).toEqual([3, 2, 1]);
    expect(game).toMatchObject({ isOver: true, lives: 0, score: 2 });
    expect(stepGame(game, { seconds: 1, height: 0, aspect: 1 })).toBe(game);
  });
  it('leaves time to breathe, then sinks', () => {
    let game = newGame(0.1);
    const wait = (steps) => { for (let i = 0; i < steps; i += 1) game = stepGame(game, { seconds: 0.02, height: null, aspect: 0.46 }); return game.y; };
    expect(wait(50)).toBeCloseTo(0.5);
    expect(wait(80)).toBeLessThan(0.45);
  });
  it('gets faster and narrower, up to a limit', () => {
    expect(levelAt(10).speed).toBeGreaterThan(levelAt(0).speed);
    expect(levelAt(10).half).toBeLessThan(levelAt(0).half);
    expect(levelAt(500)).toEqual(levelAt(40));
  });
});

describe('the scene', () => {
  it('colours the ribbon by the note sung and keeps it short', () => {
    let trail = growTrail([], { travelled: 0, y: 0.5, midi: 60 });
    trail = growTrail(trail, { travelled: 1, y: 0.5, midi: null });
    expect(trail.map(({ color }) => color)).toEqual([SEESOUND[0], SEESOUND[0]]);
    for (let i = 0; i < 200; i += 1) trail = growTrail(trail, { travelled: i, y: 0, midi: 69 });
    expect(trail).toHaveLength(TRAIL_POINTS);
  });
});

describe('Glider', () => {
  let now;
  let frame;
  const run = (seconds) => act(() => { for (let i = 0; i < seconds * 60; i += 1) { now += 1000 / 60; frame(now); } });
  const hear = (hz) => act(() => { for (let i = 0; i < 18; i += 1) mic.onChunk(sing(hz, { length: 2048 })); });
  const start = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start' })); }); };
  beforeEach(() => {
    now = 0;
    localStorage.clear();
    Object.assign(mic, { onChunk: null, fail: null, stop: vi.fn() });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (callback) => { frame = callback; return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('AudioContext', class { sampleRate = RATE; resume = async () => {}; close = async () => {}; });
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn() }, configurable: true });
    const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    drawScene(ctx, { width: 10, height: 20 }, newGame(0.1), []);
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('learns the voice, plays, loses its lives and starts again at once', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // every gate in the middle
    render(<Glider homeHref="/" />);
    await start();
    expect(screen.getByText('Say “aah”')).toBeTruthy();
    hear(200);
    run(0.1);
    expect(screen.queryByText('Say “aah”')).toBeNull();
    hear(200 * 2 ** (11 / 12)); // far too high for the first gate
    run(4);
    expect(screen.getByRole('img', { name: '2 lives left' })).toBeTruthy();
    run(14);
    fireEvent.click(screen.getByRole('button', { name: 'Again' }));
    expect(document.querySelector('.glider').dataset.phase).toBe('play');
    expect(screen.getByRole('img', { name: '3 lives left' })).toBeTruthy();
  });

  it('can be played with the arrow keys, and keeps the best score', async () => {
    render(<Glider homeHref="/" />);
    await start();
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    run(4);
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    for (let i = 0; i < 8; i += 1) fireEvent.keyDown(window, { key: 'ArrowUp' });
    run(60);
    expect(screen.getByText('New best!')).toBeTruthy();
    expect(Number(localStorage.getItem('seesound.glider.best'))).toBeGreaterThan(0);
  });

  it('explains a blocked microphone and lets you try again', async () => {
    mic.fail = Object.assign(new Error('no'), { name: 'NotAllowedError' });
    render(<Glider homeHref="/" />);
    await start();
    expect(screen.getByRole('alert').textContent).toMatch(/blocked/i);
    expect(screen.getByRole('button', { name: 'Start' }).disabled).toBe(false);
  });

  it('lets go of the microphone when the page is left, and carries on afterwards', async () => {
    render(<Glider homeHref="/" />);
    await start();
    hear(200);
    run(0.1);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(mic.stop).toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Carry on' })); });
    expect(document.querySelector('.glider').dataset.phase).toBe('play');
  });
});
