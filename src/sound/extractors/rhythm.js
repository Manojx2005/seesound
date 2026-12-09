import { spectralFlux } from '../../rhythm/onset.js';

export const onsetSpectrum = (spectrum) => spectrum.map((bin) => Math.log1p(bin * 0.1));

export function onsetStep(current, previous, t, history) {
  const flux = previous ? spectralFlux(previous, current) : 0;
  const floor = history.flux.reduce((sum, value) => sum + value, 0) / (history.flux.length || 1);
  const events = history.events.filter((time) => time > t - 2);
  const newHit = flux > Math.max(1e-5, floor * 2.4) && t - (events.at(-1) ?? -Infinity) > 0.08;
  return { flux: [...history.flux.slice(-31), flux], events: newHit ? [...events, t] : events };
}

export const onsetRate = (events, elapsed) => events.length / Math.max(0.25, Math.min(2, elapsed));
