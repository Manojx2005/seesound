// What a recorded clip is: its format, size, name and length. Pure.

// MP4 first: phones, photo apps and messengers all open it. WebM is for browsers that cannot record MP4.
// The level (4.0) covers 1280 × 720 at 30 fps.
const TYPES = Object.freeze([
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E028,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
]);

export const CLIP_FPS = 30;
export const VIDEO_BITS = 5_000_000;
export const AUDIO_BITS = 192_000; // music, not speech
/** About 1 GB. The recording then finishes by itself and the clip is kept, before a phone runs out of memory. */
export const MAX_SECONDS = 30 * 60;

const LONG_SIDE = 1280;
const BLOCK = 16; // video encoders work in 16 px blocks

/** The first format this browser can record, or null. */
export function clipType(Recorder = globalThis.MediaRecorder) {
  if (typeof Recorder?.isTypeSupported !== 'function') return null;
  return TYPES.find((type) => Recorder.isTypeSupported(type)) ?? null;
}

/** True when this browser can record a canvas with sound. */
export function canRecord(win = globalThis) {
  return Boolean(clipType(win.MediaRecorder)) && typeof win.HTMLCanvasElement?.prototype?.captureStream === 'function';
}

/** The video's size: the shape of the screen, 1280 px on its longer side. */
export function clipSize({ width, height }) {
  const scale = LONG_SIDE / Math.max(width, height, 1);
  const fit = (side) => Math.max(BLOCK, Math.round((side * scale) / BLOCK) * BLOCK);
  return { width: fit(width), height: fit(height) };
}

const two = (n) => String(n).padStart(2, '0');

/** 'SeeSound 2026-12-22 19-30-05.mp4' (no colons: Windows does not allow them). */
export function clipName(type, date = new Date()) {
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join('-');
  return `SeeSound ${day} ${time}.${type.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
}

/** 84 → '1:24', 3725 → '1:02:05'. */
export function clipTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** The chords heard, as coloured stretches: [{ at, color }] and the clip's length → [{ color, seconds }]. */
export function clipColours(marks, seconds) {
  return marks
    .map(({ at, color }, i) => ({ color, seconds: (marks[i + 1]?.at ?? seconds) - at }))
    .filter((part) => part.seconds > 0);
}
