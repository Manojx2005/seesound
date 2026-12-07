// Anti-flicker helpers: the models update about once a second and their scores
// wobble, so what the screen shows only changes when a change is real.

export const HOLD_MS = 2500; // a new headline must lead this long before it replaces the old one
export const ORDER_MARGIN = 0.02; // a genre must beat the one above by this much to swap places

/** Smoothing factor for an exponential moving average, based on elapsed time. */
export function emaAlpha(elapsedMs, timeConstantMs) {
  if (!(elapsedMs > 0)) return 1;
  return 1 - Math.exp(-elapsedMs / timeConstantMs);
}

/**
 * Sticky choice between candidate values identified by key. The shown value
 * changes only after a different candidate has been proposed continuously for
 * holdMs. The shown value's own details (same key) update straight away.
 * state: { key, value, pendingKey, pendingSince } | null
 */
export function stickyChoice(state, key, value, now, holdMs = HOLD_MS) {
  if (!state) return { key, value, pendingKey: null, pendingSince: null };
  if (key === state.key) return { key, value, pendingKey: null, pendingSince: null };
  if (key !== state.pendingKey) return { ...state, pendingKey: key, pendingSince: now };
  if (now - state.pendingSince >= holdMs) return { key, value, pendingKey: null, pendingSince: null };
  return state;
}

/**
 * VU-meter behaviour for the input level: rises instantly, falls back smoothly,
 * so the bar doesn't jitter with every audio block. Returns the level to show.
 */
export function meterLevel(previous, next, elapsedMs, releaseMs = 350) {
  if (next >= previous) return next;
  const decayed = previous * Math.exp(-Math.max(0, elapsedMs) / releaseMs);
  return Math.max(next, decayed);
}

/** On/off switch with separate thresholds, so a value hovering near one line can't flip it. */
export function hysteresis(isOn, value, { on, off }) {
  return isOn ? value >= off : value >= on;
}

/**
 * Order items by score, but keep the previous order unless an item beats the
 * one above it by more than margin. items: [{ label, score }]. Returns a new array.
 */
export function stableOrder(previousLabels, items, margin = ORDER_MARGIN) {
  const byLabel = new Map(items.map((item) => [item.label, item]));
  const kept = previousLabels.filter((label) => byLabel.has(label)).map((label) => byLabel.get(label));
  const added = items.filter((item) => !previousLabels.includes(item.label)).sort((a, b) => b.score - a.score);
  const order = [...kept, ...added];
  let swapped = true;
  while (swapped) {
    swapped = false;
    for (let i = 1; i < order.length; i += 1) {
      if (order[i].score > order[i - 1].score + margin) {
        [order[i - 1], order[i]] = [order[i], order[i - 1]];
        swapped = true;
      }
    }
  }
  return order;
}
