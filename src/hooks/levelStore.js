/**
 * The input level, kept outside React state: it changes about 20 times a second, and only the meter and the stage
 * canvas read it, so the rest of the app is not rendered again for it.
 */
export function createLevelStore() {
  let level = 0;
  const subscribers = new Set();
  return {
    get: () => level,
    set(next) {
      if (next === level) return;
      level = next;
      subscribers.forEach((notify) => notify());
    },
    subscribe(notify) {
      subscribers.add(notify);
      return () => subscribers.delete(notify);
    },
  };
}
