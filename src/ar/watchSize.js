/**
 * The size of an element on the page and whether any of it is on screen, for a loop that needs them on every frame: asking the
 * element itself makes the browser lay the page out again whenever something has changed. Returns { size: () => [width, height], isSeen, stop }.
 */
export function watchSize(element) {
  const measure = () => [element.clientWidth || 1, element.clientHeight || 1];
  let size = measure();
  let isSeen = true;
  const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { size = measure(); });
  const moved = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => { isSeen = entries.at(-1).isIntersecting; });
  resized?.observe(element);
  moved?.observe(element);
  return {
    size: () => (resized ? size : measure()),
    isSeen: () => isSeen,
    stop() { resized?.disconnect(); moved?.disconnect(); },
  };
}
