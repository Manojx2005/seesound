// Online recognition providers. The server uses Shazam (RapidAPI) when its key is
// set, otherwise AudioTag, and tells the browser which clip format to send.
import { identifyClip as audiotagIdentify } from './audiotag.js';
import { identifyClip as shazamIdentify } from './shazam.js';

export const PROVIDERS = Object.freeze({
  // Shazam takes 3–5 s of raw 44.1 kHz audio (under 500 KB) and reports the position in the song.
  shazam: Object.freeze({ id: 'shazam', name: 'Shazam', clipSeconds: 5, clipRate: 44100, identify: shazamIdentify }),
  // AudioTag prefers 15–30 s; 12 s of 8 kHz audio is its native format and saves the free allowance.
  audiotag: Object.freeze({ id: 'audiotag', name: 'AudioTag', clipSeconds: 12, clipRate: 8000, identify: audiotagIdentify }),
});

/** The provider to use, with its key, or null when no key is configured. */
export function pickProvider({ shazamKey = '', audiotagKey = '' } = {}) {
  if (shazamKey) return { ...PROVIDERS.shazam, key: shazamKey };
  if (audiotagKey) return { ...PROVIDERS.audiotag, key: audiotagKey };
  return null;
}

/** What the browser needs to know (never the key). */
export function publicConfig(provider) {
  return provider
    ? { enabled: true, provider: provider.name, clipSeconds: provider.clipSeconds, clipRate: provider.clipRate }
    : { enabled: false, provider: null };
}
