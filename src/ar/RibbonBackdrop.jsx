import { useEffect, useState } from 'react';
import { DEMO } from './demoSong.js';
import { FxCanvas } from './FxCanvas.jsx';
import { WHOLE_VIEW } from './fxRenderer.js';
import { shaderSettings, strandColors } from './screenFx.js';
import { useReducedMotion } from '../hooks/useReducedMotion.js';

const CHORD_MS = 4200;
const CALM = Object.freeze({ current: 0.42 }); // sound energy: a gentle glow

/** The start screen's picture: the same ribbons as in the camera view, moving calmly through the demo's chords. */
export function RibbonBackdrop() {
  const isReduced = useReducedMotion();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (isReduced) return undefined;
    const timer = setInterval(() => setStep((n) => (n + 1) % DEMO.chords.length), CHORD_MS);
    return () => clearInterval(timer);
  }, [isReduced]);
  const { notes, tint } = strandColors(DEMO.chords[step], null, null);
  const settings = {
    drive: CALM, notes, tint, fx: shaderSettings('prism'), line: WHOLE_VIEW, boxes: [],
    isMusicOn: true, isReduced, isRippleOn: false, mirror: false, beatAt: null,
  };
  return <div className="ribbon-backdrop" aria-hidden="true"><FxCanvas settings={settings} /></div>;
}
