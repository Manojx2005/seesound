// Box maths. Every box is [x, y, w, h] as 0–1 fractions of the image, the
// SceneFrame convention, so nothing downstream needs to know the image size.

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** A detector box in pixels ({xmin, ymin, xmax, ymax}) as a clamped 0–1 [x, y, w, h]. */
export function fromCorners({ xmin, ymin, xmax, ymax }, width, height) {
  if (!(width > 0) || !(height > 0)) throw new Error(`image size must be positive, got ${width}×${height}`);
  const x0 = clamp01(Math.min(xmin, xmax) / width);
  const y0 = clamp01(Math.min(ymin, ymax) / height);
  const x1 = clamp01(Math.max(xmin, xmax) / width);
  const y1 = clamp01(Math.max(ymin, ymax) / height);
  return [x0, y0, x1 - x0, y1 - y0];
}

/** A 0–1 box back to pixel corners (used for oracle detections). */
export function toCorners([x, y, w, h], width, height) {
  return { xmin: x * width, ymin: y * height, xmax: (x + w) * width, ymax: (y + h) * height };
}

export const area = ([, , w, h]) => Math.max(0, w) * Math.max(0, h);
export const center = ([x, y, w, h]) => [x + w / 2, y + h / 2];

export function intersection([ax, ay, aw, ah], [bx, by, bw, bh]) {
  const w = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
  const h = Math.min(ay + ah, by + bh) - Math.max(ay, by);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Intersection over union, 0–1. */
export function iou(a, b) {
  const inter = intersection(a, b);
  const union = area(a) + area(b) - inter;
  return union > 0 ? inter / union : 0;
}

/** How much of `inner` lies inside `outer`, 0–1. */
export function containment(inner, outer) {
  const a = area(inner);
  return a > 0 ? intersection(inner, outer) / a : 0;
}

/** Grow a box by a fraction of its size on every side (not clamped). */
export function expand([x, y, w, h], fraction) {
  const dx = w * fraction;
  const dy = h * fraction;
  return [x - dx, y - dy, w + 2 * dx, h + 2 * dy];
}

/** True when the value is a usable 0–1 box. */
export function isValidBox(box) {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) return false;
  const [x, y, w, h] = box;
  const EPS = 1e-6;
  return x >= -EPS && y >= -EPS && w > 0 && h > 0 && x + w <= 1 + EPS && y + h <= 1 + EPS;
}
