import { flushSync } from 'react-dom';

const wantsLessMotion = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

// What rises in by itself when it first appears (motion.css).
const RISING = '.app > main > *, .start > *, .tiles > *, .covers > ul > li';

/**
 * Tells motion.css which way the next page comes from, 1 for the right and -1 for the left, and how far the old one was scrolled.
 * It stays set until the next change: taking it away at the end could reach a quick second change instead.
 */
export function describePageChange(way, scrolled = 0) {
  const { dataset, style } = document.documentElement;
  dataset.way = way > 0 ? 'next' : way < 0 ? 'back' : 'same';
  const offset = `${-Math.round(scrolled)}px`;
  if (offset !== (style.getPropertyValue('--old-page-at') || '0px')) style.setProperty('--old-page-at', offset); // the whole page is styled again: only when needed
}

/**
 * Applies a state change as one smooth motion (motion.css says how each part moves). Browsers without view
 * transitions, and people who ask for less motion, get the change at once.
 */
export function withViewTransition(change) {
  if (!globalThis.document?.startViewTransition || document.hidden || wantsLessMotion()) { change(); return; }
  const transition = document.startViewTransition(() => {
    flushSync(change);
    // The page moves as one: its parts must not rise as well. The mark is never removed, or they would rise after the change.
    document.querySelectorAll(RISING).forEach((part) => { part.dataset.arrived = ''; });
  });
  transition.ready.catch(() => { /* skipped, for example by a second click: the change itself still applied */ });
}
