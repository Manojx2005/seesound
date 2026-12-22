// Aim the stage light at the people in view.
// Positions are in the stage light's 100 × 100 box (it is stretched over the whole view). Pure.
import { coverScale } from './playerMask.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * Turns 0–1 video boxes into view % boxes, through the cover crop and the front camera's mirror.
 * Boxes that end up wholly off screen are left out.
 * @param {{ box: number[], isSinger?: boolean }[]} items
 */
export function targetsInView(items, video, view, isMirrored = false) {
  if (!(video?.width > 0) || !(view?.width > 0)) return [];
  const [shownX, shownY] = coverScale(video, view);
  return items.flatMap(({ box: [x, y, w, h], isSinger = false, faceId, shirt }) => {
    const left = isMirrored ? 1 - x - w : x;
    const vx = ((left - 0.5) / shownX + 0.5) * 100;
    const vy = ((y - 0.5) / shownY + 0.5) * 100;
    const vw = (w / shownX) * 100;
    const vh = (h / shownY) * 100;
    if (faceId != null && (vx + vw / 2 < 0 || vx + vw / 2 > 100 || vy + vh / 2 < 0 || vy + vh / 2 > 100)) return [];
    if (vx + vw <= 0 || vx >= 100 || vy + vh <= 0 || vy >= 100) return [];
    return [{ x: vx, y: vy, w: vw, h: vh, isSinger, ...(shirt ? { shirt } : {}), ...(faceId == null ? {} : { faceId }) }];
  });
}

const center = (p) => p.x + p.w / 2;

// A fast face update can move outside the slower body box. Keep its pairing until the next body scan.
export function focusFaces(players, faces, links = new Map()) {
  const remaining = new Set(players ?? []);
  const visible = [];
  for (const face of faces) {
    const x = center(face);
    const y = face.y + face.h / 2;
    let body = links.get(face.faceId);
    if (!remaining.has(body)) {
      body = [...remaining].filter((p) => Math.abs(x - center(p)) <= p.w * 0.6 && y >= p.y - face.h && y <= p.y + p.h)
        .sort((a, b) => Math.abs(center(a) - x) - Math.abs(center(b) - x))[0];
    }
    remaining.delete(body);
    visible.push({ ...face, body, isSinger: body?.isSinger ?? false });
  }
  links.clear();
  for (const p of visible) if (p.body) links.set(p.faceId, p.body);
  return [...visible, ...remaining];
}

// Reject audience heads before matching, including faces detected independently of the body model.
export function onStage(p, audience, line, face = false) {
  const x = center(p);
  const y = p.y + p.h * (face ? 0.5 : 0.18);
  if (y >= line * 100) return false;
  return !audience.some((a) => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h);
}

// Prioritize known faces, then rank all plausible pairs together. Extrapolate short
// movements through crossings and use torso colour when people turn away.
function matchPeople(previous, observations, now) {
  const pairs = [];
  for (const p of observations) {
    const body = p.faceId == null ? p : p.body;
    for (const old of previous) {
      if (p.faceId != null && old.faceId != null) {
        if (p.faceId === old.faceId) pairs.push({ p, old, score: -1 });
        continue;
      }
      const dt = Math.min(400, now - old.movedAt);
      const dx = center(p) - center(old) - old.vx * dt;
      const dy = p.y - old.y;
      const d = Math.hypot(dx, dy * 0.7);
      if (d > Math.max(10, Math.min(26, old.w * 0.8), p.w * 0.5)) continue;
      const color = body?.shirt && old.shirt
        ? Math.hypot(...body.shirt.map((v, i) => v - old.shirt[i])) / 14 : 0;
      pairs.push({ p, old, score: d + color + (body ? Math.abs(body.h - old.h) * 0.2 : 0) });
    }
  }
  const matches = new Map();
  const available = new Set(previous);
  for (const { p, old } of pairs.sort((a, b) => a.score - b.score)) {
    if (matches.has(p) || !available.has(old)) continue;
    matches.set(p, old);
    available.delete(old);
  }
  return { matches, available };
}

// Longer than the wait between two fast looks (DETECT_FAST_MS), so one miss does not blink the light.
export const SPOT_HOLD_MS = 900;

// Keep a stable lamp when detections change order or switch between face and body.
export function createSpotTracker() {
  let previous = [];
  let nextId = 0;
  const links = new Map();
  let leadId;
  return (players, faces, now, audience = [], line = 1) => {
    const stage = players.filter((p) => onStage(p, audience, line));
    const heads = faces.filter((p) => onStage(p, audience, line, true));
    const observations = focusFaces(stage, heads, links);
    previous = previous.filter((p) => onStage(p.body ?? p, audience, line));
    previous = previous.filter((p) => !p.held || now - p.seen < SPOT_HOLD_MS);
    const { matches, available } = matchPeople(previous, observations, now);
    const tracks = observations.map((p) => {
      const face = p.faceId != null;
      const body = face ? p.body : p;
      const old = matches.get(p);
      // Use the last measured silhouette through brief body misses. A face alone gives an approximate standing height.
      const measured = body ?? old?.measured;
      const width = measured?.w ?? p.w * 3.3;
      const height = measured?.h ?? p.h * 7.5;
      const w = old ? old.w + (width - old.w) * 0.38 : width;
      const h = old ? old.h + (height - old.h) * 0.38 : height;
      // A missing face must not pull a moving light back to an older body observation.
      if (!face && old?.body === body) return { ...old, seen: now, held: false };
      const x = center(p) - w / 2;
      const y = face ? p.y - p.h * 0.32 : p.y;
      const id = old?.id ?? nextId++;
      const dt = old ? now - old.movedAt : 0;
      const vx = dt > 0 && dt < 600 ? clamp((center(p) - center(old)) / dt, -0.09, 0.09) : 0;
      const shirt = body?.shirt ?? old?.shirt;
      return { id, body, measured, shirt, vx, movedAt: now, faceId: p.faceId ?? old?.faceId, x, y, w, h, isSinger: p.isSinger, seen: now, held: false };
    });
    for (const old of available) {
      if (now - old.seen < SPOT_HOLD_MS) tracks.push({ ...old, held: true });
    }
    previous = tracks.sort((a, b) => a.id - b.id);
    const lead = previous.find((p) => p.id === leadId);
    if (!lead) leadId = singerTarget(previous)?.id;
    return previous.map((p) => ({ ...p, lead: p.id === leadId }));
  };
}

/** The cone starts above the head, spans the shoulders and reaches a pool just below the feet. */
export function beamOnto(target) {
  const aim = clamp(center(target), 0, 100);
  const foot = clamp(target.y + target.h * 1.05, 5, 99);
  const top = clamp(target.y - target.h * 0.65, -40, 0);
  // Keep the sides of the camera view clear even for close-ups.
  const width = clamp(target.w * 1.35, 11, 68);
  return { aim, foot, top, width };
}

/** Each person gets one lamp. Cycle the chord colours for larger groups. */
export function aimBeams(lamps, targets, lead = null) {
  const singer = targets.find((t) => t.lead) ?? singerTarget(targets);
  return targets.map((target, i) => {
    const tone = lamps.length ? lamps[(target.id ?? i) % lamps.length] : null;
    const accent = target === singer || !tone ? lead : null;
    return {
      name: target.id ?? i, held: target.held,
      color: accent?.color ?? tone?.color ?? '#ffdfae',
      opacity: tone?.opacity ?? 0.55,
      ...beamOnto(target),
    };
  });
}

/** Pick the initial lead by microphone, then rightmost position. Keep it until the performer leaves. */
export function singerTarget(targets) {
  if (targets.length === 0) return null;
  return targets.find((t) => t.isSinger) ?? targets.reduce((a, b) => (b.x > a.x ? b : a));
}
