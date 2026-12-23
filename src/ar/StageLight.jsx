import { useEffect, useState } from 'react';
import { beamsFor, rightBeamFor } from '../visual/stageLight.js';
import { noteColor } from '../harmony/palette.js';
import { useReducedMotion } from '../hooks/useReducedMotion.js';
import { useBeamGlide } from './beamGlide.js';
import { aimBeams } from './spotTargets.js';

const FLOOR_PEAK = Object.freeze({ change: 0.95, beat: 0.55 }); // a chord change lights the floor brighter

/** One beam per visible person. The chord and melody supply its colour.
 * @param {{ chord: object|null, musicalKey: object|null, melody?: object|null, beat: object|null, isFlashOn?: boolean,
 *   onPulse?: Function|null, targets?: object[]|null, showLabels?: boolean }} props showLabels: the note names at the lamps
 */
export function StageLight({ chord, musicalKey, melody = null, beat, isFlashOn = true, onPulse = null, targets = [], showLabels = true }) {
  const lamps = beamsFor(chord);
  const rightBeam = rightBeamFor(melody, musicalKey);
  const beams = aimBeams(lamps, targets ?? [], rightBeam);
  const beamRef = useBeamGlide(beams, useReducedMotion());
  const accentFor = (id) => noteColor((lamps.length ? lamps[id % lamps.length].pc : null) ?? melody?.pc ?? musicalKey?.tonic ?? id % 12);
  return (
    <div className="stage-light" aria-hidden="true">
      <svg className="stage-beams" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <linearGradient id="stage-shaft">
            <stop stopColor="white" stopOpacity="0" />
            <stop offset="0.18" stopColor="white" stopOpacity="0.52" />
            <stop offset="0.5" stopColor="white" stopOpacity="0.85" />
            <stop offset="0.82" stopColor="white" stopOpacity="0.52" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id="stage-soft" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
            <rect width="100" height="100" fill="url(#stage-shaft)" />
          </mask>
        </defs>
        {beams.map((beam) => (
          <g key={beam.name} ref={beamRef(beam.name)} className="stage-beam" data-held={beam.held} style={{ color: beam.color }}>
            <defs>
              <linearGradient id={`shaft-${beam.name}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0.24" stopColor="currentColor" />
                <stop offset="1" stopColor={accentFor(beam.name)} />
              </linearGradient>
              <radialGradient id={`pool-${beam.name}`}>
                <stop stopColor="currentColor" stopOpacity="0.78" />
                <stop offset="0.6" stopColor={accentFor(beam.name)} stopOpacity="0.38" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </radialGradient>
            </defs>
            <polygon points="32,0 68,0 100,94 0,94" mask="url(#stage-soft)" fill={`url(#shaft-${beam.name})`} opacity={beam.opacity * 0.72} />
            <ellipse cx="50" cy="94" rx="50" ry="5.5" fill={`url(#pool-${beam.name})`} />
          </g>
        ))}
      </svg>
      {showLabels && (
        <ol className="stage-lamps">
          {lamps.map((beam) => <li key={beam.name} style={{ left: `${beam.lamp}%`, color: beam.color }}>{beam.letter + beam.accidental}</li>)}
          {rightBeam?.label && <li key="melody" className="is-melody" style={{ left: '81%', color: rightBeam.color }}>{rightBeam.label}</li>}
        </ol>
      )}
      {isFlashOn && <FloorPulse beat={beat} onPulse={onPulse} />}
    </div>
  );
}

/** A warm pool of light on the stage floor, restarted on every beat. Keyed by beat, so each one replays. */
function FloorPulse({ beat, onPulse }) {
  const [shown, setShown] = useState(null);
  useEffect(() => {
    if (!beat) return undefined;
    const delay = Number.isFinite(beat.flashAt) ? Math.max(0, beat.flashAt - performance.now()) : 0;
    const timer = setTimeout(() => setShown(beat), delay);
    return () => clearTimeout(timer);
  }, [beat]);

  useEffect(() => {
    if (!shown || !onPulse) return undefined;
    const frame = requestAnimationFrame((paintedAt) => onPulse(shown, paintedAt));
    return () => cancelAnimationFrame(frame);
  }, [shown, onPulse]);

  if (!shown) return null;
  return <span key={shown.id} className="stage-floor" style={{ '--peak': shown.isChange ? FLOOR_PEAK.change : FLOOR_PEAK.beat }} />;
}
