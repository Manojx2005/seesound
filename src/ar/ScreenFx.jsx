import { noteColor } from '../harmony/palette.js';
import { beamsFor, chordVoicing, hazeFor } from '../visual/stageLight.js';
import { FxCanvas } from './FxCanvas.jsx';
import { MASK, WHOLE_VIEW } from './fxRenderer.js';
import { stageBottom } from './playerMask.js';
import { BOKEH, overlayColors, shaderSettings, strandColors } from './screenFx.js';
import { useReducedMotion } from '../hooks/useReducedMotion.js';

/** What the effects cover: the whole view for a speaker or this device, else the detected players, else the stage above the crowd line. */
export function maskFor(target, boxes) {
  if (target === 'speaker' || target === 'device') return MASK.all;
  return boxes.length > 0 ? MASK.players : MASK.stage;
}

// Without camera input: the chord's colours fill the room behind (or, without WebGL, instead of) the ribbons.
export function ChordWash({ isMusicOn, chord, musicalKey, melody }) {
  const harmony = chord ?? (musicalKey && { root: musicalKey.tonic, quality: musicalKey.mode });
  const notes = chordVoicing(harmony);
  const root = notes[0]?.pc ?? melody?.pc;
  const third = notes[1]?.pc ?? (root + 4) % 12;
  const fifth = notes[2]?.pc ?? (root + 7) % 12;
  return (
    <div className="chord-wash" data-on={isMusicOn} aria-hidden="true">
      <span style={{ color: noteColor(root) ?? '#9554ff' }} />
      <span style={{ color: noteColor(third) ?? '#15decc' }} />
      <span style={{ color: noteColor(fifth) ?? '#ff5a91' }} />
    </div>
  );
}

/** Without a camera: light leaks and sparkles. With one: only the band's haze, above the stage's bottom edge. */
function FxOverlays({ hasCamera, hasHaze, effect, isMusicOn, bottom, chord, musicalKey, melody }) {
  const colors = hasCamera ? null : overlayColors(effect, chord, musicalKey, melody); // never washes out a real picture
  return (
    <div className="fx-overlays" data-on={isMusicOn} aria-hidden="true" style={{ '--stage-bottom': `${(bottom * 100).toFixed(1)}%` }}>
      {colors && (
        <>
          <span className="fx-leak is-a" style={{ color: colors.left }} />
          <span className="fx-leak is-b" style={{ color: colors.right }} />
        </>
      )}
      {hasHaze && hazeFor(beamsFor(chord)).map((cloud, i) => (
        <span key={i} className="stage-haze" style={{ '--c': cloud.color, left: cloud.x + '%', top: cloud.y + '%', animationDelay: cloud.delay + 's' }} />
      ))}
      {colors && <div className="fx-bokeh-layer">{BOKEH.map((b, i) => (
        <span key={`b${i}`} className="fx-bokeh" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.size}vmin`, height: `${b.size}vmin`, color: colors.spots[i % colors.spots.length], animationDelay: `${b.delay}s` }} />
      ))}</div>}
    </div>
  );
}

/**
 * The screen effects over the camera.
 * @param {{ videoRef: object, effect: string, target: 'band'|'speaker'|'device', chord?: object|null, musicalKey?: object|null, melody?: object|null, isMusicOn: boolean, beat: object|null,
 *   isRippleOn?: boolean, isMirrored: boolean, hasCamera: boolean, crowdLine: number, boxes: number[][], peopleRef?: { current: object }|null }} props
 *   peopleRef: the people's outline (usePersonMask); the light passes behind them; onFrame: called with the canvas after every frame, for a recording
 */
export function ScreenFx({ drive, videoRef, effect, target, isMusicOn, beat, isRippleOn = true, chord, musicalKey, melody, isMirrored, hasCamera, crowdLine, boxes, peopleRef = null, onFrame = null }) {
  const isReduced = useReducedMotion();
  if (effect === 'off') return null;
  const mask = maskFor(target, boxes);
  const video = videoRef.current;
  const videoSize = video ? { width: video.videoWidth, height: video.videoHeight } : null;
  const view = { width: globalThis.innerWidth || 1, height: globalThis.innerHeight || 1 };
  const bottom = mask === MASK.all ? 1 : stageBottom(mask === MASK.players ? boxes : [], videoSize, view, crowdLine);
  const { notes, tint } = strandColors(chord, musicalKey, melody);
  const settings = {
    drive, tint, notes, melody, onFrame,
    fx: shaderSettings(effect), line: hasCamera && target === 'band' ? crowdLine : WHOLE_VIEW, boxes: hasCamera ? boxes : [], peopleRef, videoRef, isMusicOn, isReduced, isRippleOn,
    mirror: isMirrored, beatAt: Number.isFinite(beat?.flashAt) ? beat.flashAt : null,
  };
  return (
    <div className="screen-fx" data-effect={effect} data-mask={mask}>
      {!hasCamera && <ChordWash isMusicOn={isMusicOn} chord={chord} musicalKey={musicalKey} melody={melody} />}
      <FxCanvas settings={settings} />
      <FxOverlays hasCamera={hasCamera} hasHaze={hasCamera && target === 'band'} effect={effect} isMusicOn={isMusicOn} bottom={bottom} chord={chord} musicalKey={musicalKey} melody={melody} />
    </div>
  );
}
