import { useEffect, useMemo, useState } from 'react';
import { DEMO } from '../ar/demoSong.js';
import { FxCanvas } from '../ar/FxCanvas.jsx';
import { WHOLE_VIEW } from '../ar/fxRenderer.js';
import { shaderSettings, strandColors } from '../ar/screenFx.js';
import { usePalette } from '../hooks/usePalette.js';
import { useReducedMotion } from '../hooks/useReducedMotion.js';
import { levelToIntensity } from './stageModel.js';

const CALM_CHORD_MS = 4200;
const CALM_DRIVE = 0.42;
const RESTING_DRIVE = 0.25; // listening, but silent
const MIN_SIDE = 720; // on a still page, fewer pixels than this show as steps along the ribbons
const FX = shaderSettings('prism');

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
    isRippleOn: isListening, mirror: false, minSide: MIN_SIDE, beatAt: isListening ? harmony.beats.at(-1)?.flashAt ?? null : null,
  };
  return <div className="page-ribbons" data-view={view} aria-hidden="true"><FxCanvas settings={settings} /></div>;
}
