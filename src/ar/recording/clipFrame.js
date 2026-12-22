// Draws one frame of the recording: what the screen shows, without its buttons. The camera, the ribbons of sound, the
// stage light and the chord's name. Everything is drawn in the screen's own CSS pixels and scaled to the video.
import { shortName } from '../../harmony/theory.js';

const ROOM = '#07050b';
const BEAM = [[32, 0], [68, 0], [100, 94], [0, 94]]; // the shaft in StageLight.jsx, in its 100 × 100 box
const SHAFT = [[0, 0], [0.18, 0.52], [0.5, 0.85], [0.82, 0.52], [1, 0]]; // soft edges
const WASHES = [[0, 0.34], [1, 0.49], [0.44, 1]]; // where ChordWash puts each colour

/** The part of a picture that fills `view` when cropped like CSS object-fit: cover. */
export function coverCrop(picture, view) {
  const scale = Math.max(view.width / picture.width, view.height / picture.height);
  const [width, height] = [view.width / scale, view.height / scale];
  return { x: (picture.width - width) / 2, y: (picture.height - height) / 2, width, height };
}

/** 'rgb(1, 2, 3)' and an opacity → 'rgba(1, 2, 3, 0.5)'. */
export function withAlpha(color, alpha) {
  const parts = color.match(/[\d.]+/g);
  return parts ? `rgba(${parts.slice(0, 3).join(', ')}, ${alpha})` : 'rgba(0, 0, 0, 0)';
}

function drawCamera(ctx, view, video, isMirrored) {
  const crop = coverCrop({ width: video.videoWidth, height: video.videoHeight }, view);
  ctx.save();
  if (isMirrored) {
    ctx.translate(view.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, view.width, view.height);
  ctx.restore();
}

/** Without a camera: the chord's colours in the empty room, read from the page so they fade exactly like it. */
function drawRoom(ctx, view, root) {
  const wash = root?.querySelector('.chord-wash');
  if (!wash) return;
  const shown = Number(getComputedStyle(wash).opacity);
  [...wash.children].forEach((span, i) => {
    const style = getComputedStyle(span);
    const [x, y] = [WASHES[i][0] * view.width, WASHES[i][1] * view.height];
    const glow = ctx.createRadialGradient(x, y, 0, x, y, Math.max(view.width, view.height) * 0.72);
    glow.addColorStop(0, withAlpha(style.color, shown * Number(style.opacity)));
    glow.addColorStop(1, withAlpha(style.color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, view.width, view.height);
  });
}

/** The stage light, read from the page: it glides and fades there, so only the page knows where it is now. */
function drawBeams(ctx, view, root) {
  const light = root?.querySelector('.ar-light');
  if (!light) return;
  const shown = Number(getComputedStyle(light).opacity) * Number(getComputedStyle(light.querySelector('.stage-beams')).opacity);
  if (!(shown > 0.01)) return;
  light.querySelectorAll('.stage-beam').forEach((beam) => {
    const style = getComputedStyle(beam);
    const strength = shown * Number(style.opacity) * Number(beam.querySelector('polygon')?.getAttribute('opacity') ?? 0);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.scale(view.width / 100, view.height / 100);
    ctx.translate(50, 0); // the lamp: .stage-beam's transform-origin
    if (style.transform && style.transform !== 'none') ctx.transform(...style.transform.match(/-?[\d.]+(?:e-?\d+)?/g).map(Number));
    ctx.translate(-50, 0);
    const shaft = ctx.createLinearGradient(0, 0, 100, 0);
    SHAFT.forEach(([at, alpha]) => shaft.addColorStop(at, withAlpha(style.color, alpha * strength)));
    ctx.fillStyle = shaft;
    ctx.beginPath();
    BEAM.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.fill();
    ctx.restore();
  });
}

const FRAME_PX = 3; // the white edge of the camera's small window (.is-world .ar-video)

/** World fills the view, and the camera is a small window on it: drawn where the page shows it now. */
function drawWindow(ctx, view, video, isMirrored) {
  const box = video.getBoundingClientRect();
  const radius = Math.min(box.width, box.height) * 0.17;
  const round = (grow) => {
    ctx.beginPath();
    ctx.roundRect(box.left - grow, box.top - grow, box.width + 2 * grow, box.height + 2 * grow, radius + grow);
  };
  ctx.save();
  ctx.fillStyle = '#ffffff';
  round(FRAME_PX);
  ctx.fill();
  round(0);
  ctx.clip();
  ctx.translate(box.left, box.top);
  drawCamera(ctx, { width: box.width, height: box.height }, video, isMirrored);
  ctx.restore();
}

function drawChord(ctx, chord, color) {
  ctx.save();
  ctx.font = "800 38px Unbounded, 'Zen Kaku Gothic New', sans-serif";
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = 10;
  ctx.fillText(shortName(chord), 20, 24);
  ctx.shadowColor = color ?? 'transparent';
  ctx.shadowBlur = 24;
  ctx.fillText(shortName(chord), 20, 24);
  ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx the recording's canvas
 * @param {{ view: { width: number, height: number }, video: HTMLVideoElement|null, isMirrored: boolean,
 *   isWindow?: boolean, light: HTMLCanvasElement|null, root: Element|null, chord: object|null, color: string|null }} scene
 *   isWindow: the camera is a small window over the light; light: the latest frame of the effect, or null while none shows
 */
export function drawClipFrame(ctx, { view, video, isMirrored, light, root, chord, color, isWindow = false }) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = ROOM;
  ctx.fillRect(0, 0, width, height);
  // When the phone is turned while recording, the video keeps its shape and the new view fills it.
  const scale = Math.max(width / view.width, height / view.height);
  ctx.setTransform(scale, 0, 0, scale, (width - view.width * scale) / 2, (height - view.height * scale) / 2);
  const hasVideo = video?.videoWidth > 0;
  if (hasVideo && !isWindow) drawCamera(ctx, view, video, isMirrored);
  else if (!hasVideo) drawRoom(ctx, view, root);
  if (light) ctx.drawImage(light, 0, 0, view.width, view.height);
  if (hasVideo && isWindow) drawWindow(ctx, view, video, isMirrored);
  drawBeams(ctx, view, root);
  if (chord) drawChord(ctx, chord, color);
}
