import { useEffect, useRef } from 'react';
import { MASK_SIDE, maskSections, mergeMasks } from './personMask.js';
import { coverScale } from './playerMask.js';

const HAVE_CURRENT_DATA = 2;
const IDLE_MS = 300; // no picture, a hidden page or no music: look again soon
const MIN_PAUSE_MS = 25;
const SECTIONS = 2; // read at a time: the whole view and one part of it
const NOBODY = Object.freeze({ mask: null, version: 0 });

const makeWorker = () => new Worker(new URL('./personMask.worker.js', import.meta.url), { type: 'module' });

/**
 * A reader that copies sections of the visible camera picture into the model's squares. All of them are drawn first and
 * read back once: every read makes the page wait for the graphics card.
 */
function sectionReader() {
  const canvas = document.createElement('canvas');
  canvas.width = MASK_SIDE;
  canvas.height = MASK_SIDE * SECTIONS;
  const context = canvas.getContext('2d');
  if (!context) return null;
  return (video, rects, [shownX, shownY]) => {
    const { videoWidth, videoHeight } = video;
    rects.forEach(([x, y, w, h], i) => context.drawImage(video,
      ((1 - shownX) / 2 + x * shownX) * videoWidth, ((1 - shownY) / 2 + y * shownY) * videoHeight,
      w * shownX * videoWidth, h * shownY * videoHeight, 0, i * MASK_SIDE, MASK_SIDE, MASK_SIDE));
    const { data } = context.getImageData(0, 0, MASK_SIDE, MASK_SIDE * SECTIONS);
    const size = data.length / SECTIONS;
    return rects.map((_, i) => data.slice(i * size, (i + 1) * size));
  };
}

/**
 * Keeps an up-to-date outline of the people in the visible camera picture while `enabled`, in a ref so it never
 * re-renders the page. Without the model (offline, an old phone) the ref stays empty and nothing is hidden.
 * @returns {{ current: { mask: Uint8Array|null, version: number } }} mask: 256 × 256 over the view, unmirrored, 255 = person
 */
export function usePersonMask(videoRef, enabled, isMusicOn, { createWorker = makeWorker } = {}) {
  const peopleRef = useRef(NOBODY);
  const latest = useRef({ isMusicOn, createWorker });
  latest.current = { isMusicOn, createWorker };

  useEffect(() => {
    if (!enabled) return undefined;
    const read = sectionReader();
    let worker;
    try {
      worker = read && latest.current.createWorker();
    } catch (error) {
      console.warn('People outlines unavailable', error);
    }
    if (!worker) return undefined;
    let timer = null;
    let turn = 0;
    let started = 0;
    let viewKey = '';
    let layers = [];
    let asked = [];

    function capture() {
      const video = videoRef.current;
      if (!latest.current.isMusicOn || document.hidden || !(video?.videoWidth > 0) || video.readyState < HAVE_CURRENT_DATA) {
        timer = setTimeout(capture, IDLE_MS);
        return;
      }
      const view = { width: globalThis.innerWidth || 1, height: globalThis.innerHeight || 1 };
      const key = `${view.width}x${view.height}`;
      if (key !== viewKey) { // turned or resized: the old outlines no longer fit
        viewKey = key;
        layers = maskSections(view.width, view.height).map((rect) => ({ rect, mask: null }));
      }
      started = performance.now();
      turn = (turn + 1) % (layers.length - 1);
      asked = [0, turn + 1];
      const shown = coverScale({ width: video.videoWidth, height: video.videoHeight }, view);
      const pictures = read(video, asked.map((i) => layers[i].rect), shown);
      worker.postMessage({ pictures }, pictures.map((picture) => picture.buffer));
    }
    function stop() {
      clearTimeout(timer);
      worker.terminate();
      peopleRef.current = NOBODY;
    }
    function fail(reason) {
      console.warn('People outlines unavailable', reason);
      stop();
    }
    worker.onerror = (event) => fail(event.message);
    worker.onmessage = ({ data }) => {
      if (data.error) return fail(data.error);
      if (data.ready) return capture();
      layers = layers.map((layer, i) => (asked.includes(i) ? { ...layer, mask: data.masks[asked.indexOf(i)] } : layer));
      peopleRef.current = { mask: mergeMasks(layers), version: peopleRef.current.version + 1 };
      // One picture in flight, with a pause that grows on slow phones so the camera and the sound keep their time.
      timer = setTimeout(capture, Math.max(MIN_PAUSE_MS, (performance.now() - started) * 0.5));
      return undefined;
    };
    return stop;
  }, [videoRef, enabled]);

  return peopleRef;
}
