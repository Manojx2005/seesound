import { useSyncExternalStore } from 'react';
import { getPalette, subscribePalette } from '../harmony/palette.js';

/** The twelve note colours in use. Re-renders the calling component when the listener changes one. */
export const usePalette = () => useSyncExternalStore(subscribePalette, getPalette, getPalette);
