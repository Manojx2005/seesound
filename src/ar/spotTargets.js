// Where the stage light goes: at the players and loudspeakers the detector found, never at empty background.
// Positions are in the stage light's 100 × 100 box (it is stretched over the whole view). Pure.
import { coverScale } from './playerMask.js';

const LAMP_Y = 4; // the lamp rig hangs along the top
const HIT = 0.55; // a beam lands a little below the middle of its target (a player's chest, a speaker's cone)
const HALF = Object.freeze({ min: 5, max: 22, share: 0.45 }); // beam half-width at its foot, % of the view
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * Turns 0–1 video boxes into view % boxes, through the cover crop and the front camera's mirror.
 * Boxes that end up wholly off screen are left out.
 * @param {{ box: number[], isSinger?: boolean }[]} items
 */
export function targetsInView(items, video, view, isMirrored = false) {
  if (!(video?.width > 0) || !(view?.width > 0)) return [];
  const [shownX, shownY] = coverScale(video, view);
  return items.flatMap(({ box: [x, y, w, h], isSinger = false }) => {
    const left = isMirrored ? 1 - x - w : x;
    const vx = ((left - 0.5) / shownX + 0.5) * 100;
    const vy = ((y - 0.5) / shownY + 0.5) * 100;
    const vw = (w / shownX) * 100;
    const vh = (h / shownY) * 100;
    if (vx + vw <= 0 || vx >= 100 || vy + vh <= 0 || vy >= 100) return [];
    return [{ x: vx, y: vy, w: vw, h: vh, isSinger }];
  });
}

/** A beam polygon from a lamp at the top to a target. */
export function beamOnto(lamp, target) {
  const aim = clamp(target.x + target.w / 2, 0, 100);
  const foot = clamp(target.y + target.h * HIT, 20, 96);
  const half = clamp(target.w * HALF.share, HALF.min, HALF.max);
  return { aim, foot, points: `${lamp},${LAMP_Y} ${(aim - half).toFixed(1)},${foot.toFixed(1)} ${(aim + half).toFixed(1)},${foot.toFixed(1)}` };
}

/**
 * The chord's beams aimed at the targets, one target per beam in turn (biggest targets first, so the nearest
 * players get light). With no targets there is nothing to light: no beams.
 */
export function aimBeams(beams, targets) {
  if (targets.length === 0) return [];
  const ordered = [...targets].sort((a, b) => b.w * b.h - a.w * a.h);
  return beams.map((beam, i) => ({ ...beam, ...beamOnto(beam.lamp, ordered[i % ordered.length]) }));
}

/** Fog where each aimed beam crosses the air, halfway down it. */
export const hazeOnBeams = (beams) => beams.map((beam, i) => ({
  color: beam.color,
  x: (beam.lamp + beam.aim) / 2,
  y: (LAMP_Y + beam.foot) / 2 + (i % 2) * 6,
  delay: -i * 1.6,
}));

/** The melody beam's target: whoever holds the microphone, else the right-most target. */
export function singerTarget(targets) {
  if (targets.length === 0) return null;
  return targets.find((t) => t.isSinger) ?? targets.reduce((a, b) => (b.x > a.x ? b : a));
}
