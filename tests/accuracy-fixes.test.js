import { describe, expect, it } from 'vitest';
import { chordCandidates, smoothChord } from '../src/sound/harmony/chord.js';
import { fallbackActivations } from '../src/sound/notes/fallback.js';

const RATE = 22050;
const HOP_MS = 256 * 1000 / RATE;

describe('power chord versus a triad with a quiet third', () => {
  it('reads C, a softer E and G as C major, not C5', () => {
    const chroma = [1, 0, 0, 0, .35, 0, 0, 1, 0, 0, 0, 0];
    const chord = smoothChord([chordCandidates(chroma, null)]);
    expect(chord.symbol).toBe('C:maj');
  });

  it('still reads a bare root and fifth as a power chord', () => {
    const chroma = [1, 0, 0, 0, .05, 0, 0, 1, 0, 0, 0, 0];
    expect(smoothChord([chordCandidates(chroma, null)]).symbol).toBe('C:5');
  });
});

describe('spectral note fallback', () => {
  const tone = (seconds, amplitude, envelope = () => 1) => Float32Array.from({ length: Math.round(seconds * RATE) },
    (_, i) => amplitude * envelope(i / RATE) * Math.sin(2 * Math.PI * 440 * i / RATE));
  const window = (audio) => ({ audio, sampleRate: RATE, windowStart: 0, commitStart: 0, commitEnd: audio.length / RATE * 1000 });
  const sounding = (frames, from, to) => frames.filter(({ t }) => t >= from && t < to);

  it('hears a quiet note at about −60 dBFS', () => {
    const frames = fallbackActivations(window(tone(1.5, .0014)));
    const middle = sounding(frames, 500, 1000);
    expect(middle.every(({ pitches }) => pitches.some(({ midi }) => midi === 69))).toBe(true);
  });

  it('lets go of a note once only its decaying reverb tail is left', () => {
    // 0.8 s held, then a tail falling 40 dB per second (a room with RT60 ≈ 1.5 s).
    const audio = tone(2, .3, (t) => t < .8 ? 1 : 10 ** (-2 * (t - .8)));
    const frames = fallbackActivations(window(audio));
    expect(sounding(frames, 300, 750).every(({ pitches }) => pitches.length > 0)).toBe(true);
    const tail = sounding(frames, 1200 + 10 * HOP_MS, 1900);
    expect(tail.every(({ pitches }) => pitches.length === 0)).toBe(true);
  });

  it('keeps a steady held note on (no decay, no false release)', () => {
    const frames = fallbackActivations(window(tone(2, .3)));
    expect(sounding(frames, 300, 1900).every(({ pitches }) => pitches.length > 0)).toBe(true);
  });
});
