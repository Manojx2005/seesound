// Phone-specific AR helpers: portrait lock and URL debug/feature flags. Pure/safe.

/** Attempts to lock screen orientation to portrait; resolves to 'locked' or 'unsupported' without throwing. */
export async function lockPortrait(scr = globalThis.screen) {
  const lock = scr?.orientation?.lock;
  if (typeof lock !== 'function') return 'unsupported';
  try {
    await lock.call(scr.orientation, 'portrait');
    return 'locked';
  } catch {
    return 'unsupported';
  }
}

/** True when ?debug is present in the URL query string. */
export function isDebug(search = globalThis.location?.search ?? '') {
  return new URLSearchParams(search).has('debug');
}

/** True when ?melody=off is set in the URL query string (used to compare CPU with/without melody). */
export function isMelodyOff(search = globalThis.location?.search ?? '') {
  return new URLSearchParams(search).get('melody') === 'off';
}
