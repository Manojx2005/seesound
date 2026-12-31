import { useSyncExternalStore } from 'react';

const KEY = 'seesound.saveMemory';
const subscribers = new Set();
const read = () => { try { return localStorage.getItem(KEY) === 'on'; } catch { return false; } };
let isOn = read();

/** The "save memory" switch, remembered between visits (off by default). On: the style models are never loaded. */
export function setMemorySaver(on) {
  isOn = on;
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* storage may be blocked */ }
  subscribers.forEach((notify) => notify());
}

const subscribe = (notify) => { subscribers.add(notify); return () => subscribers.delete(notify); };

/** Whether memory is being saved: no music style, Japanese styles or instrument names then. */
export const useMemorySaver = () => useSyncExternalStore(subscribe, () => isOn);
