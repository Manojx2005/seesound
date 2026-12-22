import { normalizeLoudness } from '../audio/loudness.js';
import { resample } from '../audio/resample.js';

/** Captured audio at a model's sample rate, boosted to a steady level so quiet input is heard like normal music. */
export const modelInput = (audio, fromRate, toRate) => normalizeLoudness(resample(audio, fromRate, toRate));
