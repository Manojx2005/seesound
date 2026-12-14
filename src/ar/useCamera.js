import { useCallback, useEffect, useRef, useState } from 'react';
import { FACING, cameraConstraints, cameraErrorKey, cameraSupport, otherFacing } from './camera.js';

const stopStream = (stream) => stream?.getTracks().forEach((track) => track.stop());

/**
 * The live camera behind the AR overlay. Attach videoRef to a <video playsInline muted>.
 * status: 'off' | 'starting' | 'on' | 'paused' | 'error'; errorKey is a translation key when status is 'error'.
 */
export function useCamera() {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const requestRef = useRef(0); // a newer start() wins over a slower earlier one
  const facingRef = useRef(FACING.back);
  const [state, setState] = useState({ status: 'off', facing: FACING.back, errorKey: null });

  const stop = useCallback(() => {
    requestRef.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setState((prev) => ({ ...prev, status: 'off', errorKey: null }));
  }, []);

  const pause = useCallback(() => {
    requestRef.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setState((prev) => (prev.status === 'on' || prev.status === 'starting'
      ? { ...prev, status: 'paused', errorKey: null }
      : prev));
  }, []);

  const start = useCallback(async (facing = FACING.back) => {
    facingRef.current = facing;
    const support = cameraSupport();
    if (support !== 'ok') {
      setState({ status: 'error', facing, errorKey: cameraErrorKey(support) });
      return false;
    }
    requestRef.current += 1;
    const request = requestRef.current;
    stopStream(streamRef.current);
    streamRef.current = null;
    setState({ status: 'starting', facing, errorKey: null });
    try {
      const stream = await navigator.mediaDevices.getUserMedia(cameraConstraints(facing));
      if (request !== requestRef.current) {
        stopStream(stream);
        return false;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {}); // muted inline video may autoplay; if not, the stream still shows on the next frame
      }
      setState({ status: 'on', facing, errorKey: null });
      return true;
    } catch (error) {
      if (request === requestRef.current) setState({ status: 'error', facing, errorKey: cameraErrorKey(error) });
      return false;
    }
  }, []);

  const resume = useCallback(() => start(facingRef.current), [start]);
  const flip = useCallback(() => start(otherFacing(facingRef.current)), [start]);

  useEffect(() => () => {
    requestRef.current += 1;
    stopStream(streamRef.current);
  }, []);

  return { videoRef, ...state, start, stop, pause, resume, flip };
}
