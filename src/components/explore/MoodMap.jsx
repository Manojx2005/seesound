import { useEffect, useState } from 'react';
import { averageLevel } from '../inspector/closerLook.js';
import { t } from '../../ui/i18n/index.js';

const EVERY_MS = 1000;
const STEP = 0.01; // smaller moves than this are not drawn
const CORNERS = ['tense', 'lively', 'sad', 'gentle'];

/** Where the music sits, 0–1 from sad to happy and from calm to energetic, or null before both are known. */
export function moodPoint(history) {
  const happy = averageLevel(history, 'affect.valence');
  const energy = averageLevel(history, 'affect.arousal');
  return happy === null || energy === null ? null : { happy, energy };
}

const isSamePoint = (a, b) => a === b || Boolean(a && b && Math.abs(a.happy - b.happy) < STEP && Math.abs(a.energy - b.energy) < STEP);

/** The mood as one glowing point on a field of colour, so it can be seen rather than read. */
export function MoodMap({ store }) {
  const [point, setPoint] = useState(() => moodPoint(store.snapshot()));
  useEffect(() => {
    const timer = setInterval(() => setPoint((shown) => {
      const next = moodPoint(store.snapshot());
      return isSamePoint(shown, next) ? shown : next;
    }), EVERY_MS);
    return () => clearInterval(timer);
  }, [store]);
  const at = point ?? { happy: 0.5, energy: 0.5 };
  return (
    <div className="mood-map">
      <div className={`mood-point${point ? '' : ' is-empty'}`} aria-hidden="true"
        style={{ transform: `translate(${(at.happy * 100).toFixed(1)}%, ${((1 - at.energy) * 100).toFixed(1)}%)` }} />
      {CORNERS.map((corner) => <span key={corner} className="mood-corner">{t('mood.' + corner)}</span>)}
    </div>
  );
}
