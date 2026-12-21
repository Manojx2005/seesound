// Which address a phone should open for the AR camera, and the QR code for it. Pure.
import { encode } from 'uqr';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * The AR address to put in the QR code:
 *  - the page itself, when it is already on https at an address other devices can reach (tunnel, Wi-Fi, a deployed site);
 *  - else the address `npm run dev:phone` reported (tunnel or local-network https);
 *  - else null: a phone can't open localhost, and plain http gives it no camera or microphone.
 * @param {{ protocol: string, hostname: string, origin: string }} location
 * @param {string} base import.meta.env.BASE_URL
 * @param {{ kind: string, ar: string }|null} phone from GET /api/phone-url
 */
export function phoneArAddress(location, base, phone) {
  if (location?.protocol === 'https:' && !LOCAL_HOSTS.has(location.hostname)) {
    return { url: `${location.origin}${base}ar.html`, kind: 'here' };
  }
  if (phone?.ar) return { url: phone.ar, kind: phone.kind };
  return null;
}

const UNAVAILABLE = Object.freeze({ state: 'unavailable', phone: null, reason: null });

/**
 * Phone access from the dev server (server/phoneModePlugin.js): { state, phone, reason }. POST starts the tunnel.
 * A static build has no such API, and a network error counts the same: state 'unavailable'.
 */
export async function phoneAccess(fetcher = globalThis.fetch, { start = false } = {}) {
  try {
    const response = await fetcher('/api/phone-url', { method: start ? 'POST' : 'GET', cache: 'no-store' });
    if (!response.ok) return UNAVAILABLE;
    const body = await response.json();
    return typeof body?.state === 'string' ? body : UNAVAILABLE;
  } catch {
    return UNAVAILABLE;
  }
}

/** True on a phone or tablet (touch first): there the AR page is the phone version, with no QR code to show. */
export const isTouchDevice = (win = globalThis) => Boolean(win.matchMedia?.('(pointer: coarse)').matches);

/** True when this page is open on the computer itself (localhost), so phones need another address. */
export const isOnThisComputer = (location = globalThis.location) => LOCAL_HOSTS.has(location?.hostname);

/** The QR code for a URL as one SVG path (one unit square per dark module), and its size in modules. */
export function qrPath(text, border = 2) {
  const { data, size } = encode(text, { border });
  let d = '';
  data.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x} ${y}h1v1h-1z`; }));
  return { d, size };
}
