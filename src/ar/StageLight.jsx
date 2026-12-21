import { useEffect, useState } from 'react';
import { beamsFor, hazeFor, rightBeamFor } from '../visual/stageLight.js';
import { aimBeams, beamOnto, hazeOnBeams, singerTarget } from './spotTargets.js';

const FLOOR_PEAK = Object.freeze({ change: 0.95, beat: 0.55 }); // a chord change lights the floor brighter

const MELODY_LAMP = 86;
const FIXED_MELODY_BEAM = '86,4 66,86 96,86';

/**
 * The chord's notes as coloured stage light over the camera: one beam per note (named at its lamp),
 * a melody-coloured (or key-coloured fallback) beam on the right, fog in the beams' colours, and a warm floor pool on every beat.
 * targets: what the detector found to light (players, loudspeakers, in view %). null = no detector: the beams keep
 * their fixed stage positions. [] = nothing there: no beams, since lighting empty background shows nothing.
 * @param {{ chord: object|null, musicalKey: object|null, melody?: object|null, beat: object|null, isFlashOn?: boolean,
 *   onPulse?: Function|null, targets?: object[]|null, showLabels?: boolean }} props showLabels: the note names at the lamps
 */
export function StageLight({ chord, musicalKey, melody = null, beat, isFlashOn = true, onPulse = null, targets = null, showLabels = true }) {
  const lamps = beamsFor(chord);
  const beams = targets ? aimBeams(lamps, targets) : lamps;
  const haze = targets ? hazeOnBeams(beams) : hazeFor(beams);
  const rightBeam = rightBeamFor(melody, musicalKey);
  const singer = targets ? singerTarget(targets) : null;
  const rightPoints = targets ? (singer ? beamOnto(MELODY_LAMP, singer).points : null) : FIXED_MELODY_BEAM;
  return (
    <div className="stage-light" aria-hidden="true">
      <svg className="stage-beams" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          {beams.map((beam, i) => (
            <linearGradient key={beam.name} id={`beam-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={beam.color} stopOpacity={beam.opacity} />
              <stop offset="0.8" stopColor={beam.color} stopOpacity="0.06" />
              <stop offset="1" stopColor={beam.color} stopOpacity="0" />
            </linearGradient>
          ))}
          {rightBeam && (
            <linearGradient id="beam-key" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={rightBeam.color} stopOpacity="0.55" />
              <stop offset="0.8" stopColor={rightBeam.color} stopOpacity="0.05" />
              <stop offset="1" stopColor={rightBeam.color} stopOpacity="0" />
            </linearGradient>
          )}
        </defs>
        {beams.map((beam, i) => (
          <g key={beam.name} className="stage-beam" style={{ animationDelay: `${-i * 1.7}s` }}>
            <polygon points={beam.points} fill={`url(#beam-${i})`} />
          </g>
        ))}
        {rightBeam && rightPoints && <g className="stage-beam" style={{ animationDelay: '-2.5s' }}><polygon points={rightPoints} fill="url(#beam-key)" /></g>}
      </svg>
      {haze.map((cloud, i) => (
        <span key={i} className="stage-haze" style={{ '--c': cloud.color, left: `${cloud.x}%`, top: `${cloud.y}%`, animationDelay: `${cloud.delay}s` }} />
      ))}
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
