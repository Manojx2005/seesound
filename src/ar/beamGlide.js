// Moves the stage light between looks at the band. People are found about nine times a second; a spring carries each
// beam between those looks at the screen's own rate, so it follows without steps and never swings past its person.
import { useEffect, useLayoutEffect, useRef } from 'react';

const PULL = 18; // 1/s: how eagerly a beam follows; it trails a walking person by about 0.1 s
const LONGEST_STEP_S = 0.05; // after a hidden page or a long pause, carry on gently
const STILL = 0.02; // % of the view: closer and slower than this, a beam has arrived

const placeOf = ({ aim, top, width, foot }) => [aim, top, width, foot];

/** Where the beam's shape goes, as a CSS transform in StageLight's 100 × 100 box. */
export const beamTransform = ([aim, top, width, foot]) => `translate(${aim - 50}%, ${top}%) scale(${width / 100}, ${(foot - top) / 94})`;

/** One step of a critically damped spring: the exact solution, so it is as steady at 30 frames a second as at 120. */
export function glide({ at, speed }, target, seconds) {
  const fade = Math.exp(-PULL * seconds);
  const next = at.map((value, i) => {
    const gap = value - target[i];
    const push = (speed[i] + PULL * gap) * seconds;
    return [target[i] + (gap + push) * fade, (speed[i] - PULL * push) * fade];
  });
  return { at: next.map(([value]) => value), speed: next.map(([, value]) => value) };
}

export const hasArrived = ({ at, speed }, target) => at.every((value, i) => Math.abs(value - target[i]) < STILL && Math.abs(speed[i]) < STILL * PULL);

/**
 * Writes every beam's transform straight to its element, without rendering React per frame. A new beam starts on its
 * person; with Reduce Motion every beam jumps there.
 * @returns {(name: number|string) => (element: Element|null) => void} the ref for each beam's element
 */
export function useBeamGlide(beams, isReduced) {
  const elements = useRef(new Map());
  const moving = useRef(new Map());
  const targets = useRef(new Map());
  const frame = useRef(0);
  const last = useRef(0);
  const refs = useRef(new Map());

  useLayoutEffect(() => {
    targets.current = new Map(beams.map((beam) => [beam.name, placeOf(beam)]));
    for (const name of moving.current.keys()) if (!targets.current.has(name)) moving.current.delete(name);
    const show = (name) => { elements.current.get(name).style.transform = beamTransform(moving.current.get(name).at); };
    for (const [name, target] of targets.current) {
      if (!moving.current.has(name) || isReduced) {
        moving.current.set(name, { at: target, speed: target.map(() => 0) });
        show(name);
      }
    }
    function step(now) {
      const seconds = Math.min(LONGEST_STEP_S, Math.max(0, (now - last.current) / 1000));
      last.current = now;
      let isMoving = false;
      for (const [name, target] of targets.current) {
        const state = moving.current.get(name);
        if (hasArrived(state, target)) continue;
        moving.current.set(name, glide(state, target, seconds));
        show(name);
        isMoving = true;
      }
      frame.current = isMoving ? requestAnimationFrame(step) : 0; // still beams cost nothing
    }
    if (!frame.current && [...targets.current].some(([name, target]) => !hasArrived(moving.current.get(name), target))) {
      last.current = performance.now();
      frame.current = requestAnimationFrame(step);
    }
  }, [beams, isReduced]);

  useEffect(() => () => { cancelAnimationFrame(frame.current); frame.current = 0; }, []);

  return (name) => {
    if (!refs.current.has(name)) {
      refs.current.set(name, (element) => {
        if (element) elements.current.set(name, element);
        else {
          elements.current.delete(name);
          refs.current.delete(name);
        }
      });
    }
    return refs.current.get(name);
  };
}
