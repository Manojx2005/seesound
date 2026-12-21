import { useEffect, useRef, useState } from 'react';
import { runPipeline } from '../vision/pipeline.js';
import {
  AR_MODEL_ID, DETECT_EVERY_MS, DETECT_SIDE, SLOW_LIMIT, SLOW_MS,
  canRunDetector, detectorDevice, holdPlayers, nextDetectDelay, performerBoxes, spotTargets,
} from './playerMask.js';

const HAVE_CURRENT_DATA = 2;
const JPEG_QUALITY = 0.7;
const IDLE = Object.freeze({ status: 'off', boxes: [], targets: [], error: null });

const makeWorker = () => new Worker(new URL('../vision/detector.worker.js', import.meta.url), { type: 'module' });

/** A small JPEG of the current camera frame, or null when there is no frame yet. */
export async function grabFrame(video, doc = globalThis.document) {
  if (!video || video.readyState < HAVE_CURRENT_DATA || !(video.videoWidth > 0)) return null;
  const scale = Math.min(1, DETECT_SIDE / Math.max(video.videoWidth, video.videoHeight));
  const canvas = doc.createElement('canvas');
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
}

/**
 * Finds the band (people + instruments, audience set apart) and loudspeakers in the camera picture with the vision detector,
 * about every 1.5 s while `enabled`. Weak phones, slow detections and load errors fall back to status
 * 'unavailable' | 'slow' | 'error' with no boxes, and the crowd line takes over.
 * @param {{ current: HTMLVideoElement|null }} videoRef
 * @param {boolean} enabled
 * @returns {{ status: 'off'|'unavailable'|'loading'|'ready'|'slow'|'error', boxes: number[][], targets: { box: number[], isSinger: boolean }[], error: string|null }}
 *   boxes: areas the screen effects may cover (players); targets: what the stage light may aim at (players, loudspeakers)
 */
export function usePlayerDetector(videoRef, enabled, { createWorker = makeWorker, nav = globalThis.navigator } = {}) {
  const [state, setState] = useState(IDLE);
  const heldRef = useRef({ boxes: [], targets: [], seenAt: 0 });
  // Read through a ref: a new createWorker or nav on each render must not restart the detector.
  const optionsRef = useRef({ createWorker, nav });
  optionsRef.current = { createWorker, nav };

  useEffect(() => {
    const { createWorker: create, nav: navigator } = optionsRef.current;
    if (!enabled) {
      setState(IDLE);
      return undefined;
    }
    if (!canRunDetector(navigator)) {
      setState({ status: 'unavailable', boxes: [], targets: [], error: null });
      return undefined;
    }
    let worker;
    try {
      worker = create();
    } catch (error) {
      setState({ status: 'error', boxes: [], targets: [], error: error.message });
      return undefined;
    }
    let timer = null;
    let isStopped = false;
    let nextId = 1;
    let slowCount = 0;
    const fail = (status, error = null) => {
      isStopped = true;
      clearTimeout(timer);
      worker.terminate();
      heldRef.current = { boxes: [], targets: [], seenAt: 0 };
      setState({ status, boxes: [], targets: [], error });
    };
    const schedule = (delay) => {
      if (!isStopped) timer = setTimeout(sendFrame, delay);
    };
    async function sendFrame() {
      const blob = await grabFrame(videoRef.current);
      if (isStopped) return;
      if (!blob) {
        schedule(DETECT_EVERY_MS);
        return;
      }
      worker.postMessage({ type: 'detect', id: nextId, blob });
      nextId += 1;
    }
    worker.onmessage = ({ data }) => {
      if (isStopped) return;
      if (data.type === 'ready') {
        setState({ status: 'ready', boxes: [], targets: [], error: null });
        schedule(0);
      } else if (data.type === 'result') {
        slowCount = data.ms > SLOW_MS ? slowCount + 1 : 0;
        if (slowCount >= SLOW_LIMIT) {
          fail('slow');
          return;
        }
        const { stages } = runPipeline(data.raw, { width: data.width, height: data.height });
        heldRef.current = holdPlayers(heldRef.current, performerBoxes(stages.performers), performance.now(), spotTargets(stages.performers, stages.sources));
        setState({ status: 'ready', boxes: heldRef.current.boxes, targets: heldRef.current.targets, error: null });
        schedule(nextDetectDelay(data.ms));
      } else if (data.type === 'error') {
        if (data.id === undefined) fail('error', data.message);
        else schedule(DETECT_EVERY_MS); // one bad frame: try the next
      }
    };
    worker.onerror = (event) => fail('error', event.message || 'the detector stopped');
    setState({ status: 'loading', boxes: [], targets: [], error: null });
    worker.postMessage({ type: 'load', modelId: AR_MODEL_ID, device: detectorDevice(navigator) });
    return () => {
      isStopped = true;
      clearTimeout(timer);
      worker.terminate();
    };
  }, [enabled, videoRef]);

  return state;
}
