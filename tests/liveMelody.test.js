// The melody on the page: heard outside React, shown as its own strand.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { MAX_NOTES } from '../src/ar/fxShader.js';
import { createMelodyStore } from '../src/visual/melodyStore.js';
import { createSteadyBuffer, liveStrands } from '../src/visual/PageRibbons.jsx';

const RATE = 48000;
const CHUNK = 4800;
const tone = (hz, seconds) => Float32Array.from({ length: RATE * seconds }, (_, i) => 0.5 * Math.sin(2 * Math.PI * hz * i / RATE));

function playing() {
  let now = 0;
  const store = createMelodyStore(() => now);
  const play = (samples, run) => {
    for (let i = 0; i < samples.length; i += CHUNK) { now += 100; store.push(samples.subarray(i, i + CHUNK), { sampleRate: RATE, run }); }
  };
  return { store, play, wait: (ms) => { now += ms; } };
}

describe('the melody store', () => {
  test('hears a note, keeps one object while it lasts, and follows the next', () => {
    const { store, play } = playing();
    expect(store.get()).toBeNull();
    play(tone(440, 1), 'a');
    const first = store.get();
    expect(first).toMatchObject({ midi: 69, pc: 9 });
    play(tone(440, 0.5), 'a');
    expect(store.get()).toBe(first);
    play(tone(659.26, 1.2), 'a');
    expect(store.get()).toMatchObject({ midi: 76, pc: 4 });
  });

  test('forgets the note when the sound stops or another source starts', () => {
    const { store, play, wait } = playing();
    play(tone(440, 1), 'a');
    wait(700);
    expect(store.get()).toBeNull();
    play(tone(440, 1), 'a');
    expect(store.get()).not.toBeNull();
    play(new Float32Array(CHUNK), 'b');
    expect(store.get()).toBeNull();
  });
});

describe('the strands', () => {
  const chord = { root: 0, quality: 'major' };
  const melodyStrength = (notes) => notes[(MAX_NOTES - 1) * 4 + 3];

  test('the melody lights the last strand, and the same note is not worked out twice', () => {
    let note = null;
    const strands = liveStrands(chord, null, { get: () => note });
    expect(melodyStrength(strands().notes)).toBe(0);
    note = { midi: 76, pc: 4, octave: 5 };
    const lit = strands();
    expect(melodyStrength(lit.notes)).toBeGreaterThan(0);
    expect(lit.melody).toBe(note);
    expect(strands()).toBe(lit);
  });

  test('a page without a melody store still has its chord', () => {
    expect(liveStrands(chord, null, null)().notes[3]).toBeGreaterThan(0);
  });
});

describe('the ribbons’ buffer', () => {
  afterEach(() => vi.unstubAllGlobals());
  const onScreen = (innerHeight, devicePixelRatio) => { vi.stubGlobal('innerHeight', innerHeight); vi.stubGlobal('devicePixelRatio', devicePixelRatio); };

  test('stays the same while only the page or a phone’s address bar changes', () => {
    onScreen(844, 2);
    const bufferFor = createSteadyBuffer();
    const size = bufferFor(390, 720);
    expect(size).toEqual([462, 720]);
    vi.stubGlobal('innerHeight', 780);
    expect(bufferFor(390, 720)).toBe(size);
  });

  test('is made again for another window or another limit, never finer than the screen', () => {
    onScreen(844, 2);
    const bufferFor = createSteadyBuffer();
    const size = bufferFor(390, 720);
    vi.stubGlobal('innerHeight', 390);
    expect(bufferFor(844, 720)).not.toEqual(size);
    onScreen(900, 1);
    expect(bufferFor(1400, 800)).toEqual([800, 514]);
    expect(bufferFor(1400, 960)).toEqual([960, 617]);
    onScreen(500, 1);
    expect(bufferFor(400, 800)).toEqual([400, 500]);
  });
});
