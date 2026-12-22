// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DETECT_FAST_MS, spotTargets } from '../src/ar/playerMask.js';
import { StageLight } from '../src/ar/StageLight.jsx';
import { SPOT_HOLD_MS, aimBeams, beamOnto, createSpotTracker, singerTarget, targetsInView } from '../src/ar/spotTargets.js';
import { SOUND_SOURCE_NAMES, classOf, isSoundSource } from '../src/vision/classes.js';
import { runPipeline } from '../src/vision/pipeline.js';
import { beamsFor } from '../src/visual/stageLight.js';

afterEach(cleanup);

const C_MAJOR = { root: 0, quality: 'major', isClear: true };
const VIDEO = { width: 1280, height: 720 };

describe('loudspeakers in the vision pipeline', () => {
  it('maps the detector\'s Speaker label to a sound source, not an instrument', () => {
    expect(SOUND_SOURCE_NAMES).toEqual(['Loudspeaker']);
    expect(classOf('Speaker', 'objects365')).toBe('Loudspeaker');
    expect(classOf('Loudspeaker')).toBe('Loudspeaker');
    expect(classOf('Speaker', 'coco')).toBeNull();
    expect(isSoundSource('Loudspeaker')).toBe(true);
    expect(isSoundSource('Guitar')).toBe(false);
  });

  it('keeps loudspeakers apart, so nobody is given one as their instrument', () => {
    const raw = [
      { label: 'Person', score: 0.9, box: { xmin: 100, ymin: 50, xmax: 200, ymax: 300 } },
      { label: 'Loudspeaker', score: 0.8, box: { xmin: 120, ymin: 150, xmax: 190, ymax: 260 } }, // overlapping the person
    ];
    const { stages } = runPipeline(raw, { width: 480, height: 320 });
    expect(stages.sources).toHaveLength(1);
    expect(stages.performers).toHaveLength(1);
    expect(stages.performers[0].instrument).toBeNull();
    expect(spotTargets(stages.performers, stages.sources)).toHaveLength(1);
  });

  it('flags the player holding the microphone as the singer', () => {
    const targets = spotTargets([
      { person: { box: [0.1, 0.1, 0.2, 0.5] }, instrument: { cls: 'Guitar' } },
      { person: { box: [0.5, 0.1, 0.2, 0.5] }, instrument: { cls: 'Microphone' } },
    ]);
    expect(targets.map((t) => t.isSinger)).toEqual([false, true]);
  });
});

describe('aiming the stage light', () => {
  it('maps video boxes into the view through the crop and the mirror, dropping ones off screen', () => {
    const same = targetsInView([{ box: [0.1, 0.2, 0.2, 0.4] }], VIDEO, VIDEO);
    expect(same[0]).toMatchObject({ x: expect.closeTo(10), y: expect.closeTo(20), w: expect.closeTo(20), h: expect.closeTo(40), isSinger: false });
    expect(targetsInView([{ box: [0.1, 0.2, 0.2, 0.4] }], VIDEO, VIDEO, true)[0].x).toBeCloseTo(70);
    // A portrait phone shows only the middle of a landscape frame: a player at the far left is off screen.
    expect(targetsInView([{ box: [0, 0.2, 0.1, 0.4] }], VIDEO, { width: 390, height: 844 })).toEqual([]);
    expect(targetsInView([{ box: [0, 0, 1, 1] }], null, VIDEO)).toEqual([]);
  });

  it('aims one beam per person, and lights nothing when nothing is there', () => {
    const beams = beamsFor(C_MAJOR);
    const near = { x: 10, y: 20, w: 30, h: 60 };
    const far = { x: 70, y: 30, w: 10, h: 20 };
    const aimed = aimBeams(beams, [far, near]);
    expect(aimed).toHaveLength(2);
    expect(aimed[0].aim).toBeCloseTo(75);
    expect(aimed[1].aim).toBeCloseTo(25);
    expect(aimBeams(beams, [])).toEqual([]);
  });

  it('keeps beam feet on screen and their width sensible', () => {
    const beam = beamOnto({ x: 95, y: 90, w: 2, h: 20 });
    expect(beam.foot).toBe(99);
    expect(beam.width).toBe(11);
    const full = beamOnto({ x: 30, y: 12, w: 20, h: 70 });
    expect(full.foot).toBeGreaterThan(82);
    expect(full.width).toBeCloseTo(27);
    const closeUp = beamOnto({ x: 10, y: 5, w: 80, h: 130 });
    expect(closeUp.width).toBe(68);
    expect(closeUp.aim).toBe(50);
    expect(full.top).toBeLessThan(0);
  });

  it('retains the body size and lamp when a fast face moves outside a stale body box', () => {
    const track = createSpotTracker();
    const body = { x: 20, y: 12, w: 22, h: 72 };
    const face = { x: 27, y: 15, w: 8, h: 10, faceId: 7 };
    const [initial] = track([body], [face], 0);
    const moved = track([body], [{ ...face, x: 48 }], 140);
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({ id: initial.id, h: 72, w: 22 });
    expect(track([body], [], 250)[0].x).toBe(moved[0].x);
    expect(track([], [], 400)[0]).toMatchObject({ held: true, id: initial.id });
    expect(track([], [], 250 + DETECT_FAST_MS)[0]).toMatchObject({ held: true, id: initial.id }); // one missed look
    expect(track([], [], 251 + SPOT_HOLD_MS)).toEqual([]);
  });

  it('preserves individual lamps across reordered detections and short gaps', () => {
    const track = createSpotTracker();
    const a = { x: 12, y: 10, w: 6, h: 8, faceId: 1 };
    const b = { ...a, x: 70, faceId: 2 };
    const original = track([], [a, b], 0);
    expect(original[0].h).toBeGreaterThan(50);
    track([], [b], 120);
    const returned = track([], [b, a], 240);
    expect(returned.map((p) => p.id)).toEqual(original.map((p) => p.id));
    expect(returned.map((p) => p.faceId)).toEqual([1, 2]);
    expect(returned.every((p) => !p.held)).toBe(true);
  });

  it('keeps the melody and individual beam colours on the same people through a crossing', () => {
    const track = createSpotTracker();
    const body = (x) => ({ x, y: 16, w: 12, h: 45 });
    const lamps = beamsFor(C_MAJOR);
    const melody = { color: '#aabbcc' };
    const first = track([body(34), body(54)], [], 0);
    const initial = aimBeams(lamps, first, melody);
    track([body(47), body(41)], [], 100);
    const crossed = track([body(40), body(48)], [], 200);
    expect(crossed.map((p) => p.x)).toEqual([48, 40]);
    expect(aimBeams(lamps, crossed, melody).map((b) => b.color)).toEqual(initial.map((b) => b.color));
    expect(crossed[1].lead).toBe(true);
  });

  it('uses shirt colour to distinguish adjacent bodies after a slower scan', () => {
    const track = createSpotTracker();
    const red = { x: 40, y: 16, w: 10, h: 42, shirt: [190, 40, 20] };
    const blue = { ...red, x: 48, shirt: [15, 35, 190] };
    track([red, blue], [], 0);
    const result = track([{ ...blue, x: 40 }, { ...red, x: 48 }], [], 1500);
    expect(result.map((p) => p.x)).toEqual([48, 40]);
  });

  it('excludes audience bodies and independently seen faces, including below the adjustable line', () => {
    const track = createSpotTracker();
    const stage = { x: 10, y: 12, w: 14, h: 50 };
    const crowd = { x: 50, y: 44, w: 20, h: 50 };
    const head = { x: 54, y: 46, w: 8, h: 9, faceId: 3 };
    const low = { ...head, x: 30, y: 71, faceId: 4 };
    expect(track([stage, crowd], [head, low], 0, [crowd], 0.7)).toHaveLength(1);
    expect(track([], [head, low], SPOT_HOLD_MS + 1, [crowd], 0.7)).toHaveLength(0);
  });

  it('sends the melody beam to the singer, else the right-most target', () => {
    expect(singerTarget([])).toBeNull();
    const a = { x: 10, isSinger: false };
    const b = { x: 60, isSinger: false };
    const singer = { x: 30, isSinger: true };
    expect(singerTarget([a, b])).toBe(b);
    expect(singerTarget([a, singer, b])).toBe(singer);
  });
});

describe('StageLight with targets', () => {
  const melody = { pc: 9, octave: 4, letter: 'A', accidental: '' };

  it('tracks people independently of note count and clears empty backgrounds', () => {
    const { container, rerender } = render(<StageLight chord={C_MAJOR} musicalKey={null} melody={melody} beat={null} isFlashOn={false} />);
    expect(container.querySelectorAll('.stage-beams polygon')).toHaveLength(0);

    rerender(<StageLight chord={C_MAJOR} musicalKey={null} melody={melody} beat={null} isFlashOn={false} targets={[{ x: 40, y: 20, w: 20, h: 60, isSinger: true }]} />);
    const polygons = [...container.querySelectorAll('.stage-beams polygon')];
    expect(polygons).toHaveLength(1);
    expect(polygons[0].parentElement.style.transform).toContain('translate(0%,');
    expect(container.querySelectorAll('.stage-beam ellipse')).toHaveLength(1);

    const group = Array.from({ length: 9 }, (_, i) => ({ x: i * 10, y: 20, w: 10, h: 50 }));
    for (const chord of [C_MAJOR, null]) {
      rerender(<StageLight chord={chord} musicalKey={null} beat={null} targets={group} />);
      expect(container.querySelectorAll('.stage-beam')).toHaveLength(group.length);
    }

    rerender(<StageLight chord={C_MAJOR} musicalKey={null} melody={melody} beat={null} isFlashOn={false} targets={[]} />);
    expect(container.querySelectorAll('.stage-beams polygon')).toHaveLength(0);
    expect(container.querySelectorAll('.stage-haze')).toHaveLength(0);
    expect(container.querySelectorAll('.stage-lamps li')).toHaveLength(4); // the note names still show
  });
});
