// Camera access for the AR view: which camera to open, and what to tell the person when it fails. Pure.

export const FACING = Object.freeze({ back: 'environment', front: 'user' });

// 720p is plenty behind a colour overlay and keeps phones cool; "ideal" lets the browser pick the nearest.
const IDEAL_SIZE = Object.freeze({ width: 1280, height: 720 });

/** getUserMedia constraints for the camera facing one way (no audio: the listener opens the mic itself). */
export function cameraConstraints(facing = FACING.back) {
  return { audio: false, video: { facingMode: { ideal: facing }, width: { ideal: IDEAL_SIZE.width }, height: { ideal: IDEAL_SIZE.height } } };
}

export const otherFacing = (facing) => (facing === FACING.back ? FACING.front : FACING.back);

/** 'ok', 'insecure' (plain http on another device) or 'unsupported' (no camera API at all). */
export function cameraSupport(win = globalThis.window) {
  if (!win?.isSecureContext) return 'insecure';
  return win.navigator?.mediaDevices?.getUserMedia ? 'ok' : 'unsupported';
}

const ERROR_KEYS = Object.freeze({
  NotAllowedError: 'ar.cameraDenied',
  SecurityError: 'ar.cameraDenied',
  NotFoundError: 'ar.noCamera',
  OverconstrainedError: 'ar.noCamera',
  NotReadableError: 'ar.cameraBusy',
  AbortError: 'ar.cameraBusy',
});

/** Translation key for a getUserMedia failure, or for a cameraSupport() verdict. */
export function cameraErrorKey(error) {
  if (error === 'insecure') return 'ar.insecurePhone';
  if (error === 'unsupported') return 'ar.noCamera';
  return ERROR_KEYS[error?.name] ?? 'ar.cameraUnknown';
}
