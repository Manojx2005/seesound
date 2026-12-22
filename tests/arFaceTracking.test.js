import { describe, expect, it } from 'vitest';
import { faceTracker } from '../src/ar/useFaces.js';
import { aimBeams, focusFaces, targetsInView } from '../src/ar/spotTargets.js';
import { soundDrive } from '../src/ar/useSoundDrive.js';

describe('AR spotlight tracking', () => {
  const a = { box: [0.1, 0.2, 0.1, 0.1], descriptor: [1, 0] };
  const b = { box: [0.7, 0.2, 0.1, 0.1], descriptor: [0, 1] };
  it('recognizes returning faces even when they trade places and discards stale identities', () => {
    const track = faceTracker();
    expect(track([a, b], 0).map((f) => f.faceId)).toEqual([0, 1]);
    expect(track([], 100)).toEqual([]);
    expect(track([{ ...b, box: a.box }, { ...a, box: b.box }], 1200)).toEqual([
      { faceId: 0, box: b.box }, { faceId: 1, box: a.box },
    ]);
    expect(track([a], 6300)[0].faceId).toBe(2);
  });
  it('smooths small movements without exposing descriptors to the UI', () => {
    const track = faceTracker();
    track([a], 0);
    const [face] = track([{ box: [0.13, 0.2, 0.1, 0.1] }], 160);
    expect(face.faceId).toBe(0);
    expect(face.box[0]).toBeGreaterThan(0.1);
    expect(face.box[0]).toBeLessThan(0.13);
    expect(face).not.toHaveProperty('descriptor');
  });
  it('keeps a weaker moving face without starting a new light for a weak edge detection', () => {
    const track = faceTracker();
    const box = [0.4, 0.2, 0.2, 0.2];
    track([{ box, score: 0.8 }], 0);
    const faces = track([
      { box: [0.29, 0.2, 0.2, 0.2], score: 0.38 },
      { box: [0.42, 0.2, 0.2, 0.2], score: 0.4 },
    ], 150);
    expect(faces).toHaveLength(1);
    expect(faces[0].faceId).toBe(0);
    expect(faces[0].box[0]).toBeGreaterThan(0.4);
  });

  it('keeps distant faces through coarse scans until the next detailed frame', () => {
    const track = faceTracker();
    const small = { box: [0.46, 0.35, 0.05, 0.06], score: 0.47, small: true };
    expect(track([small], 0)).toHaveLength(0);
    const found = track([small], 100, true);
    expect(found).toHaveLength(1);
    expect(track([], 350)).toEqual(found);
    expect(track([small], 850, true)).toEqual(found);
    expect(track([], 1400, true)).toHaveLength(0);
  });

  it('keeps moving faces on their paths when they pass each other between recognition checks', () => {
    const track = faceTracker();
    const face = (x) => ({ box: [x, 0.2, 0.12, 0.16] });
    track([face(0.35), face(0.53)], 0);
    track([face(0.41), face(0.47)], 120);
    track([face(0.41), face(0.47)], 240);
    const [right, left] = track([face(0.35), face(0.53)], 360);
    expect(right.faceId).toBe(0);
    expect(left.faceId).toBe(1);
    expect(right.box[0]).toBeGreaterThan(left.box[0]);
  });

  it('mirrors faces, preserves the singer and counts everyone in frame', () => {
    const size = { width: 640, height: 480 };
    const faces = targetsInView(faceTracker()([a], 0), size, size, true);
    const singer = { x: 70, y: 10, w: 30, h: 70, isSinger: true };
    const person = { x: 0, y: 5, w: 40, h: 40 };
    const targets = focusFaces([person, singer], [...faces, { ...faces[0], faceId: 1, x: 20, y: 80 }]);
    expect(targets).toEqual([{ ...faces[0], body: singer, isSinger: true }, { ...faces[0], faceId: 1, x: 20, y: 80 }, person]);
    expect(aimBeams([{ lamp: 20 }], targets)[0].aim).toBeCloseTo(85);
    expect(focusFaces(null, [])).toEqual([]);
  });
});

describe('sound-driven light', () => {
  it('responds to level and leaves space for beat accents', () => {
    const loud = soundDrive(0, -6, 0, 150);
    expect(loud).toBeGreaterThan(soundDrive(0, -42, 0, 150));
    expect(soundDrive(0, -6, 1, 150)).toBeGreaterThan(loud);
    expect(soundDrive(1, -Infinity, 0, 150)).toBeGreaterThan(0);
    expect(soundDrive(1, -Infinity, 0, 2000)).toBeLessThan(0.01);
  });
});
