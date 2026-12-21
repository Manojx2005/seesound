// Phone-specific AR helpers: URL debug/feature flags. Pure/safe. (The view follows the phone's orientation: no lock.)

/** True when ?debug is present in the URL query string. */
export function isDebug(search = globalThis.location?.search ?? '') {
  return new URLSearchParams(search).has('debug');
}

/** True when ?melody=off is set in the URL query string (used to compare CPU with/without melody). */
export function isMelodyOff(search = globalThis.location?.search ?? '') {
  return new URLSearchParams(search).get('melody') === 'off';
}
