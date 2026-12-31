// Pictures drawn only when they come near the screen, one in each frame, so that a long page opens at once.
const MARGIN = '300px';
const observers = new Map(); // by the scrolling box they look into; null is the window
const jobs = new Map(); // element → { draw, observer, isNear }, in the order they asked
let frame = 0;

function observerIn(root) {
  if (!observers.has(root)) {
    observers.set(root, new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        const job = jobs.get(target);
        if (job) job.isNear = isIntersecting;
      }
      drawSoon();
    }, { root, rootMargin: MARGIN }));
  }
  return observers.get(root);
}

/** How far a picture is from the screen, in pixels: 0 for one that can be seen. */
function distance(element) {
  const { top, bottom } = element.getBoundingClientRect();
  return Math.max(0, top - globalThis.innerHeight, -bottom);
}

/** Measured when it is time to draw: the page may have been scrolled since. */
function nearest() {
  let best = null;
  for (const [element, { isNear }] of jobs) {
    if (!isNear) continue;
    const far = distance(element);
    if (!best || far < best.far) best = { element, far };
    if (far === 0) break;
  }
  return best?.element;
}

function drawOne() {
  frame = 0;
  const element = nearest();
  if (!element) return;
  const job = jobs.get(element);
  try {
    if (job.draw() !== 'wait') drop(element, job);
  } catch (error) {
    drop(element, job); // one broken picture does not hold up the others
    throw error;
  } finally {
    drawSoon();
  }
}

function drawSoon() {
  if (!frame && [...jobs.values()].some(({ isNear }) => isNear)) frame = requestAnimationFrame(drawOne);
}

function drop(element, job) {
  if (jobs.get(element) !== job) return; // it asked again meanwhile
  jobs.delete(element);
  job.observer.unobserve(element);
  if (job.root && ![...jobs.values()].some(({ root }) => root === job.root)) { // a box that may be gone soon: do not hold on to it
    job.observer.disconnect();
    observers.delete(job.root);
  }
}

export const canWait = () => Boolean(globalThis.IntersectionObserver);

/**
 * Calls draw once, when the element is near the screen and it is its turn: the ones in sight first. When draw returns
 * 'wait' it is asked again in the next frame. root: the box the element scrolls in, when that is not the window.
 * Browsers that cannot tell what is near draw at once. Returns how to cancel it.
 */
export function whenNear(element, draw, root = null) {
  if (!canWait()) {
    let again = 0;
    const tryNow = () => { if (draw() === 'wait') again = requestAnimationFrame(tryNow); };
    tryNow();
    return () => cancelAnimationFrame(again);
  }
  const job = { draw, root, observer: observerIn(root), isNear: false };
  jobs.set(element, job);
  job.observer.observe(element);
  return () => drop(element, job);
}
