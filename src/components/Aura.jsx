import { FAMILIES } from '../genre/taxonomy.js';
import { auraStrengths } from '../ui/copy.js';

const POSITIONS = [[20, 30], [80, 25], [50, 80], [15, 75], [85, 70], [50, 20], [30, 55], [70, 50], [40, 35], [60, 65]];
const MAX_OPACITY = 0.85;

/** One glowing colour field per genre family, sized by how strongly it is heard. */
export function Aura({ families }) {
  const strengths = families ? auraStrengths(families) : {};
  return (
    <div className="aura" aria-hidden="true">
      {FAMILIES.map((family, i) => {
        const strength = strengths[family.id] ?? 0;
        const [x, y] = POSITIONS[i % POSITIONS.length];
        return (
          <div
            key={family.id}
            className="blob"
            style={{
              '--c': family.color,
              left: `${x}%`,
              top: `${y}%`,
              opacity: strength * MAX_OPACITY,
              transform: `translate(-50%, -50%) scale(${0.6 + strength * 0.6})`,
            }}
          />
        );
      })}
    </div>
  );
}
