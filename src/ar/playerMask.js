// Where the band is: turns the vision pipeline's performers into the areas the screen effects may cover,
// and decides whether this phone can afford to run the detector at all. Pure.
import { DEFAULT_CROWD_LINE } from './screenFx.js';

/** D-FINE S on Objects365: finds people and instruments, the fastest detector that knows both. */
export const AR_MODEL_ID = 'onnx-community/dfine_s_obj365-ONNX';
/** The most player areas the shader takes (it has a fixed-size array). */
export const MAX_PLAYERS = 8;
/** Frames sent to the detector are scaled down to this long side: enough to find people on a stage. */
export const DETECT_SIDE = 640;
export const DETECT_EVERY_MS = 1500;
/** Phones and computers that detect this fast (on the GPU) look more often, so newcomers are lit sooner. */
export const FAST_MS = 200;
export const DETECT_FAST_MS = 600;
/** A detection slower than this counts as slow; after SLOW_LIMIT of them the phone falls back to the crowd line. */
export const SLOW_MS = 3000;
export const SLOW_LIMIT = 2;
/** Players stay masked this long after the detector last saw them, so a missed frame doesn't blink the effects. */
export const HOLD_MS = 3000;
const PAD = 0.03; // instruments and arms stick out of the boxes a little

/**
 * True when the phone looks strong enough to run the detector next to the camera and audio:
 * at least 4 cores, at least 4 GB (when the browser says), and no data saver.
 */
export function canRunDetector(nav = globalThis.navigator) {
  if (!nav) return false;
  if (nav.connection?.saveData) return false;
  if ((nav.hardwareConcurrency ?? 0) < 4) return false;
  return nav.deviceMemory === undefined || nav.deviceMemory >= 4;
}

/** WebGPU when the browser has it, else WebAssembly on the CPU. */
export const detectorDevice = (nav = globalThis.navigator) => (nav?.gpu ? 'webgpu' : 'wasm');

/** The smallest box holding both boxes ([x, y, w, h], 0–1). */
export function unionBox(a, b) {
  if (!b) return a;
  const x0 = Math.min(a[0], b[0]);
  const y0 = Math.min(a[1], b[1]);
  const x1 = Math.max(a[0] + a[2], b[0] + b[2]);
  const y1 = Math.max(a[1] + a[3], b[1] + b[3]);
  return [x0, y0, x1 - x0, y1 - y0];
}

/** A box grown by `pad` on every side, kept inside the image. */
export function padBox([x, y, w, h], pad = PAD) {
  const x0 = Math.max(0, x - pad);
  const y0 = Math.max(0, y - pad);
  const x1 = Math.min(1, x + w + pad);
  const y1 = Math.min(1, y + h + pad);
  return [x0, y0, x1 - x0, y1 - y0];
}

/**
 * Each performer's area: their person box joined with their instrument's (a guitar neck sticks out), padded.
 * Audience never reaches here: the pipeline has already set them apart.
 * @param {{ person: { box: number[] }, instrument?: { box: number[] }|null }[]} performers pipeline stages.performers
 */
export function performerBoxes(performers = []) {
  return performers
    .map((p) => padBox(unionBox(p.person.box, p.instrument?.box ?? null)))
    .sort((a, b) => b[2] * b[3] - a[2] * a[3])
    .slice(0, MAX_PLAYERS);
}

/** One target for each person. The shader's rectangle limit only applies to masks. */
export function spotTargets(people = []) {
  return people.map((p) => ({ box: p.person.box, isSinger: p.instrument?.cls === 'Microphone' }));
}

/**
 * The players to mask now: new boxes when the detector saw someone; the last boxes, for up to HOLD_MS,
 * when it saw no one.
 * @param {{ boxes: number[][], seenAt: number }} held
 * @param {number[][]} boxes this detection's boxes
 * @param {number} now
 */
export function holdPlayers(held, boxes, now, targets = []) {
  if (boxes.length > 0 || targets.length > 0) return { boxes, targets, seenAt: now };
  if ((held.boxes.length > 0 || held.targets?.length > 0) && now - held.seenAt <= HOLD_MS) return held;
  return { boxes: [], targets: [], seenAt: held.seenAt };
}

/** How a video frame is cropped to cover the view: the share of the video shown on each axis. */
export function coverScale(video, view) {
  const videoAspect = video.width / video.height;
  const viewAspect = view.width / view.height;
  return viewAspect > videoAspect ? [1, videoAspect / viewAspect] : [viewAspect / videoAspect, 1];
}

/** A y position in the video (0–1) as a y position in the view, after the cover crop. */
export function videoYToView(y, video, view) {
  const [, shown] = coverScale(video, view);
  return (y - 0.5) / shown + 0.5;
}

/**
 * Where the stage ends on screen: below the lowest player (so the leaks and sparkles stay with the band),
 * or the crowd line when no one is detected.
 */
export function stageBottom(boxes, video, view, crowdLine = DEFAULT_CROWD_LINE) {
  if (boxes.length === 0 || !(video?.width > 0) || !(view?.width > 0)) return crowdLine;
  const lowest = Math.max(...boxes.map(([, y, , h]) => y + h));
  return Math.min(1, Math.max(0, videoYToView(lowest, video, view)));
}

/** The next wait before detecting again: shorter after a fast detection, twice the detection's time after a slow one. */
export function nextDetectDelay(ms) {
  if (ms <= FAST_MS) return DETECT_FAST_MS;
  return ms > SLOW_MS ? ms * 2 : DETECT_EVERY_MS;
}
