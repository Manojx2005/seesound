// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { spotTargets } from '../src/ar/playerMask.js';
import { StageLight } from '../src/ar/StageLight.jsx';
import { aimBeams, beamOnto, hazeOnBeams, singerTarget, targetsInView } from '../src/ar/spotTargets.js';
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
    expect(spotTargets(stages.performers, stages.sources)).toHaveLength(2);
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

  it('aims each beam at a target, biggest first, and lights nothing when nothing is there', () => {
    const beams = beamsFor(C_MAJOR);
    const near = { x: 10, y: 20, w: 30, h: 60 };
    const far = { x: 70, y: 30, w: 10, h: 20 };
    const aimed = aimBeams(beams, [far, near]);
    expect(aimed).toHaveLength(3);
    expect(aimed[0].aim).toBeCloseTo(25); // the nearer (bigger) player first
    expect(aimed[1].aim).toBeCloseTo(75);
    expect(aimed[2].aim).toBeCloseTo(25);
    expect(aimBeams(beams, [])).toEqual([]);
    expect(hazeOnBeams(aimed)).toHaveLength(3);
  });

  it('keeps beam feet on screen and their width sensible', () => {
    const beam = beamOnto(50, { x: 95, y: 90, w: 2, h: 20 });
    expect(beam.foot).toBe(96);
    const [, left, right] = beam.points.split(' ').map((p) => Number(p.split(',')[0]));
    expect(right - left).toBeCloseTo(10); // never thinner than the minimum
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

  it('keeps fixed beams without a detector, aims at targets with one, and lights nothing on empty background', () => {
    const { container, rerender } = render(<StageLight chord={C_MAJOR} musicalKey={null} melody={melody} beat={null} isFlashOn={false} />);
    expect(container.querySelectorAll('.stage-beams polygon')).toHaveLength(4);

    rerender(<StageLight chord={C_MAJOR} musicalKey={null} melody={melody} beat={null} isFlashOn={false} targets={[{ x: 40, y: 20, w: 20, h: 60, isSinger: true }]} />);
    const polygons = [...container.querySelectorAll('.stage-beams polygon')];
    expect(polygons).toHaveLength(4);
    const feet = polygons[0].getAttribute('points').split(' ').slice(1).map((p) => Number(p.split(',')[0]));
    expect((feet[0] + feet[1]) / 2).toBeCloseTo(50); // aimed at the player's centre

    rerender(<StageLight chord={C_MAJOR} musicalKey={null} melody={melody} beat={null} isFlashOn={false} targets={[]} />);
    expect(container.querySelectorAll('.stage-beams polygon')).toHaveLength(0);
    expect(container.querySelectorAll('.stage-haze')).toHaveLength(0);
    expect(container.querySelectorAll('.stage-lamps li')).toHaveLength(4); // the note names still show
  });
});
