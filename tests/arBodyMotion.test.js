import { describe, expect, it } from 'vitest';
import { moveBody } from '../src/ar/bodyMotion.js';
import { createSpotTracker, targetsInView } from '../src/ar/spotTargets.js';

const size = { width: 160, height: 100 };
function frame(x, y) {
  const data = new Uint8ClampedArray(160 * 100 * 4);
  for (let row = 0; row < 20; row++) {
    for (let col = 0; col < 8; col++) {
      data[((row + y) * 160 + x + col) * 4 + 1] = 60 + ((row * 37 + col * 53) % 180);
    }
  }
  return { ...size, data };
}

describe('body-only motion', () => {
  const person = { box: [32 / 160, 30 / 100, 8 / 160, 20 / 100], isSinger: false };
  it('moves a single light with a distant torso without any face observations', () => {
    const track = createSpotTracker();
    const [lamp] = track(targetsInView([person], size, size), [], 0);
    const moved = moveBody(person, frame(32, 30), frame(36, 28));
    const [next] = track(targetsInView([moved], size, size), [], 110);
    expect(next.id).toBe(lamp.id);
    expect(next.x - lamp.x).toBeCloseTo(2.5);
    expect(next.y - lamp.y).toBeCloseTo(-2);
  });
  it('holds stationary targets and refuses a low contrast or missing patch', () => {
    const blank = { ...size, data: new Uint8ClampedArray(160 * 100 * 4) };
    const original = frame(32, 30);
    expect(moveBody(person, original, original)).toBe(person);
    expect(moveBody(person, blank, original)).toBe(person);
    expect(moveBody(person, original, blank)).toBe(person);
  });

});
