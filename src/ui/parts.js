// The parts of the main page that the first screen does without, and when they are fetched. vite.config.js checks what they share after a build.
import { isTouchDevice } from '../ar/phoneAddress.js';
import { afterListening } from '../harmony/listening.js';
import { createPart } from './latePart.js';

// Safari asks again for a file that failed, but never for a file which that one imports. So a part imports only what is here already:
// what it shares with another page (the sound lab, the camera) is asked for by itself first.
export const songsPart = createPart(() => import('./parts/songs.js'));
export const playPart = createPart(() => import('./parts/play.js'));
export const explorePart = createPart(() => import('../components/inspector/SoundInspector.jsx').then(() => import('./parts/explore.js')));
export const phonePart = createPart(() => import('../ar/PhoneQr.jsx').then(() => import('../components/PhoneSheet.jsx')));

const BY_TAB = { listen: songsPart, details: explorePart, learn: playPart, songs: songsPart };
const IDLE_MS = 2000; // a busy page gets them by then at the latest
const WAIT_MS = 200; // Safari cannot say when it is idle

const whenIdle = () => new Promise((resolve) => {
  if (globalThis.requestIdleCallback) requestIdleCallback(resolve, { timeout: IDLE_MS });
  else setTimeout(resolve, WAIT_MS);
});

/** What a tab shows. An unknown tab needs nothing. */
export const loadTab = (tab) => { if (Object.hasOwn(BY_TAB, tab)) BY_TAB[tab].load(); };

/** Fetches every part, one after another, so that a change of page never waits. After the listening code, which is wanted first. */
export const loadPartsSoon = () => afterListening(async () => {
  for (const part of [songsPart, playPart, explorePart, ...(isTouchDevice() ? [] : [phonePart])]) { // a phone never shows its own code
    await whenIdle();
    await part.load();
  }
});

/** A finger on a tab, or the focus: its page is fetched before the press is over. On any other button, all that is still missing is. */
export function loadAhead({ target }) {
  const button = target.closest?.('button');
  if (!button) return;
  if (button.id.startsWith('tab-')) loadTab(button.id.slice('tab-'.length));
  else loadPartsSoon();
}
