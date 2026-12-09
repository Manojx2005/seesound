// Stage 5: where each performer stands, as the camera sees the stage.
import { POSITIONS } from './classes.js';
import { center } from './geometry.js';

/** The stage column ('left' | 'center' | 'right') for a 0–1 box, from its centre. */
export function positionOf(box, columns = POSITIONS) {
  const [cx] = center(box);
  const index = Math.min(columns.length - 1, Math.max(0, Math.floor(cx * columns.length)));
  return columns[index];
}

/**
 * Add `position` and `order` (1 = leftmost) to each performer. Returns new
 * objects in left-to-right order.
 */
export function placePerformers(performers, columns = POSITIONS) {
  return [...performers]
    .sort((a, b) => center(a.person.box)[0] - center(b.person.box)[0])
    .map((performer, i) => ({ ...performer, position: positionOf(performer.person.box, columns), order: i + 1 }));
}
