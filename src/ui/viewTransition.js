import { flushSync } from 'react-dom';

const wantsLessMotion = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * Applies a state change as one smooth cross-fade (motion.css says how each part moves). Browsers without view
 * transitions, and people who ask for less motion, get the change at once.
 */
export function withViewTransition(change) {
  if (!globalThis.document?.startViewTransition || document.hidden || wantsLessMotion()) { change(); return; }
  const transition = document.startViewTransition(() => flushSync(change));
  transition.ready.catch(() => { /* skipped, for example by a second click: the change itself still applied */ });
}
