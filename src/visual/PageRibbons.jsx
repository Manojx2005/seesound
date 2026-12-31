import { useEffect, useMemo, useState } from 'react';
import { DEMO } from '../ar/demoSong.js';
import { FxCanvas } from '../ar/FxCanvas.jsx';
import { WHOLE_VIEW, bufferSize } from '../ar/fxRenderer.js';
import { shaderSettings, strandColors } from '../ar/screenFx.js';
import { usePalette } from '../hooks/usePalette.js';
import { useReducedMotion } from '../hooks/useReducedMotion.js';
import { levelToIntensity } from './stageModel.js';

const CALM_CHORD_MS = 4200;
const CALM_DRIVE = 0.42;
const RESTING_DRIVE = 0.25; // listening, but silent
const MIN_SIDE = 720; // on a still page, fewer pixels than this show as steps along the ribbons
const FX = shaderSettings('prism');
const MIDDLE_HEIGHT = 0.72; // of the window: between the tall ribbons of Listen and the short ones of Explore and Songs
const NEW_HEIGHT = 0.2; // a phone's address bar coming or going changes the height by less

/**
 * One buffer size for every page. Making the buffer again seems to hold the page for several frames, right when a page changes, and
 * the shader draws the same picture whatever the buffer's shape: the canvas only stretches it to the page's height. On an
 * upright phone the width is a compromise between the pages. Returns (width in CSS px, maxSide) => [width, height] in pixels.
 */
export function createSteadyBuffer() {
  let held = null;
  return (width, maxSide) => {
    const height = globalThis.innerHeight || 1;
    const dpr = globalThis.devicePixelRatio || 1;
    const isSame = held && held.width === width && held.maxSide === maxSide && held.dpr === dpr && Math.abs(height - held.height) < NEW_HEIGHT * held.height;
    if (!isSame) {
      const size = [bufferSize(width, height * MIDDLE_HEIGHT, dpr, maxSide)[0], bufferSize(width, height, dpr, maxSide)[1]];
      held = { width, height, maxSide, dpr, size };
    }
    return held.size;
  };
}

/** Steps slowly through the demo's chords while nothing is playing, so the page is alive before the first song. */
function useCalmChord(isCalm) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!isCalm) return undefined;
    const timer = setInterval(() => setStep((n) => (n + 1) % DEMO.chords.length), CALM_CHORD_MS);
    return () => clearInterval(timer);
  }, [isCalm]);
  return DEMO.chords[step];
}

/** Sound energy for the ribbons, read by the canvas on every frame without rendering React. */
export const liveDrive = (levelStore) => ({
  get current() { return RESTING_DRIVE + (1 - RESTING_DRIVE) * 0.85 * levelToIntensity(levelStore.get()); },
});

/**
 * The strands of the chord and, while a melody is heard, one more in its colour. Read by the canvas on every frame, so
 * a new note never renders React.
 */
export function liveStrands(chord, musicalKey, melodyStore) {
  let shown = { melody: null, notes: strandColors(chord, musicalKey, null).notes };
  return () => {
    const melody = melodyStore?.get() ?? null;
    if (melody !== shown.melody) shown = { melody, notes: strandColors(chord, musicalKey, melody).notes };
    return shown;
  };
}

/**
 * The ribbons of sound across the top of a page: one per note of the chord playing, in that note's colour, swelling
 * with loudness and rippling on the beat. view picks how tall they are and how far the page fades over them.
 * melodyStore (optional): the melody gets a strand of its own, and each of its notes opens as a form of light, higher,
 * smaller and lighter for higher notes.
 */
export function PageRibbons({ harmony, levelStore, melodyStore = null, isListening, view }) {
  const isReduced = useReducedMotion();
  const [steadyBuffer] = useState(createSteadyBuffer);
  const calmChord = useCalmChord(!isListening && !isReduced);
  const chord = isListening ? harmony.changes.at(-1) ?? null : null;
  const drive = useMemo(() => (isListening ? liveDrive(levelStore) : { current: CALM_DRIVE }), [isListening, levelStore]);
  const shownChord = chord ?? (isListening && harmony.key ? null : calmChord);
  const { tint } = strandColors(shownChord, harmony.key, null);
  const melody = isListening && !isReduced ? melodyStore : null; // with Reduce Motion, nothing changes on every note
  const palette = usePalette();
  const strands = useMemo(() => liveStrands(shownChord, harmony.key, melody), [shownChord, harmony.key, melody, palette]);
  const settings = {
    get notes() { return strands().notes; },
    get melody() { return strands().melody; },
    drive, tint, fx: FX, line: WHOLE_VIEW, boxes: [], isMusicOn: true, isReduced,
    isRippleOn: isListening, mirror: false, minSide: MIN_SIDE,
    bufferFor: view === 'lab' ? undefined : steadyBuffer, // the lab's low strip never changes page
    beatAt: isListening ? harmony.beats.at(-1)?.flashAt ?? null : null,
  };
  return <div className="page-ribbons" data-view={view} aria-hidden="true"><FxCanvas settings={settings} /></div>;
}
