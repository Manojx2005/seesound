// How loud the light glows. Pure.
const SILENT_DB = -60;
const LOUD_DB = -8;

/** Input RMS (0–1) as glow intensity 0–1, on a decibel scale so quiet music still shows. */
export function levelToIntensity(rms) {
  if (!(rms > 0)) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (db - SILENT_DB) / (LOUD_DB - SILENT_DB)));
}
