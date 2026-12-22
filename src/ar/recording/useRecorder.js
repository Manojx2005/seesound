import { useCallback, useEffect, useRef, useState } from 'react';
import { AUDIO_BITS, CLIP_FPS, MAX_SECONDS, VIDEO_BITS, canRecord, clipColours, clipName, clipSize, clipType } from './clip.js';
import { drawClipFrame } from './clipFrame.js';

const CHUNK_MS = 1000; // hands over a piece every second, so a long concert is never one block of memory
const FRAME_MS = 1000 / CLIP_FPS - 4; // a little under, so a 60 Hz screen gives every second frame
const IDLE = Object.freeze({ status: 'idle', seconds: 0, clip: null });

const currentView = () => ({ width: globalThis.innerWidth || 1, height: globalThis.innerHeight || 1 });

/** A copy of the ribbons' latest frame. Their own canvas is empty again as soon as the browser has shown it. */
function createLightCopy() {
  const copy = document.createElement('canvas');
  let isLit = false;
  return {
    take(source, isOn) {
      isLit = isOn;
      if (!isOn) return;
      if (copy.width !== source.width || copy.height !== source.height) {
        copy.width = source.width;
        copy.height = source.height;
      }
      const ctx = copy.getContext('2d');
      ctx.clearRect(0, 0, copy.width, copy.height);
      ctx.drawImage(source, 0, 0);
    },
    get frame() { return isLit ? copy : null; },
  };
}

/** Draws the scene into a canvas about 30 times a second. Returns the canvas and how to stop. */
function startPicture(readScene, light) {
  const canvas = Object.assign(document.createElement('canvas'), clipSize(currentView()));
  const ctx = canvas.getContext('2d', { alpha: false });
  let frame = 0;
  let last = -Infinity;
  const draw = (now) => {
    frame = requestAnimationFrame(draw);
    if (now - last < FRAME_MS) return;
    last = now;
    drawClipFrame(ctx, { ...readScene(), view: currentView(), light: light.frame });
  };
  drawClipFrame(ctx, { ...readScene(), view: currentView(), light: null });
  frame = requestAnimationFrame(draw);
  return { canvas, stop: () => cancelAnimationFrame(frame) };
}

/**
 * Records what the camera view shows and what SeeSound hears as one video.
 * status: 'idle' | 'recording' | 'finishing' | 'done' (with the clip) | 'error'
 * @param {{ readScene: () => object, openAudio: () => ({ stream: MediaStream, close: () => void }|null) }} options
 *   readScene: the camera, chord and page for one frame (see drawClipFrame); openAudio: the sound being listened to
 */
export function useRecorder({ readScene, openAudio }) {
  const [state, setState] = useState(IDLE);
  const run = useRef(null);
  const url = useRef(null);
  const options = useRef(null);
  options.current = { readScene, openAudio };

  const dropClip = useCallback(() => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  }, []);

  const stop = useCallback(() => {
    if (run.current?.recorder.state !== 'recording') return;
    setState((prev) => ({ ...prev, status: 'finishing' }));
    run.current.recorder.stop();
  }, []);

  const start = useCallback(() => {
    if (run.current) return;
    const type = clipType();
    dropClip();
    const light = createLightCopy();
    const startedAt = performance.now();
    const elapsed = () => (performance.now() - startedAt) / 1000;
    let picture = null;
    let audio = null;
    let timer = 0;
    const chunks = [];
    const release = () => {
      clearInterval(timer);
      picture?.stop();
      picture?.stream?.getTracks().forEach((track) => track.stop());
      audio?.close();
      run.current = null;
    };
    try {
      picture = startPicture(() => options.current.readScene(), light);
      picture.stream = picture.canvas.captureStream(CLIP_FPS);
      audio = options.current.openAudio();
      const tracks = [...picture.stream.getVideoTracks(), ...(audio?.stream.getAudioTracks() ?? [])];
      const recorder = new MediaRecorder(new MediaStream(tracks), { mimeType: type, videoBitsPerSecond: VIDEO_BITS, audioBitsPerSecond: AUDIO_BITS });
      const marks = [];
      recorder.ondataavailable = ({ data }) => { if (data?.size > 0) chunks.push(data); };
      recorder.onerror = () => { if (recorder.state !== 'inactive') recorder.stop(); }; // keeps what was recorded so far
      recorder.onstop = () => {
        const seconds = elapsed();
        const isWanted = !run.current?.isAbandoned;
        release();
        if (!isWanted) return;
        if (chunks.length === 0) {
          setState({ ...IDLE, status: 'error' });
          return;
        }
        const file = new File(chunks, clipName(type), { type: type.split(';')[0] });
        url.current = URL.createObjectURL(file);
        setState({ status: 'done', seconds, clip: { file, url: url.current, seconds, colours: clipColours(marks, seconds) } });
      };
      run.current = { recorder, light, marks, elapsed, isAbandoned: false };
      recorder.start(CHUNK_MS);
      timer = setInterval(() => {
        const seconds = elapsed();
        setState((prev) => (prev.status === 'recording' ? { ...prev, seconds } : prev));
        if (seconds >= MAX_SECONDS) stop();
      }, 1000);
      setState({ status: 'recording', seconds: 0, clip: null });
    } catch {
      release();
      setState({ ...IDLE, status: 'error' });
    }
  }, [dropClip, stop]);

  /** Forgets the clip and goes back to the camera. */
  const close = useCallback(() => {
    dropClip();
    setState(IDLE);
  }, [dropClip]);

  /** Give this to ScreenFx: it is called right after every frame of the ribbons. */
  const onLight = useCallback((canvas, isOn) => run.current?.light.take(canvas, isOn), []);
  const markColour = useCallback((color) => {
    const now = run.current;
    if (now && color && now.marks.at(-1)?.color !== color) now.marks.push({ at: now.elapsed(), color });
  }, []);

  // Leaving the app stops the camera, so the recording finishes there and the clip waits.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') stop(); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [stop]);

  useEffect(() => () => {
    if (run.current) {
      run.current.isAbandoned = true;
      run.current.recorder.stop();
    }
    dropClip();
  }, [dropClip]);

  // A clip only exists in this page: ask before the page is closed or reloaded.
  const isAtRisk = state.status !== 'idle' && state.status !== 'error';
  useEffect(() => {
    if (!isAtRisk) return undefined;
    const ask = (event) => event.preventDefault();
    globalThis.addEventListener('beforeunload', ask);
    return () => globalThis.removeEventListener('beforeunload', ask);
  }, [isAtRisk]);

  return { ...state, isSupported: canRecord(), start, stop, close, onLight, markColour };
}
