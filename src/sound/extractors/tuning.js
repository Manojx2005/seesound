const centsOf = (hz) => 1200 * Math.log2(hz / 440);
const angle = (cents) => cents * (2 * Math.PI / 100);
const centsFromAngle = (radians) => radians * (100 / (2 * Math.PI));

export function tuningObservation(frame) {
  const peaks = frame.peaks.filter(({ hz }) => hz >= 120 && hz <= 1800);
  const maximum = Math.max(0, ...peaks.map(({ amplitude }) => amplitude));
  let x = 0;
  let y = 0;
  let total = 0;
  for (const { hz, amplitude } of peaks) {
    if (amplitude < maximum * 0.15) continue;
    const weight = (amplitude / maximum) ** 2;
    x += weight * Math.cos(angle(centsOf(hz)));
    y += weight * Math.sin(angle(centsOf(hz)));
    total += weight;
  }
  const energy = frame.spectrum.reduce((sum, bin) => sum + bin * bin, 0);
  if (total === 0 || maximum ** 2 / energy < 0.06 || Math.hypot(x, y) < 0.65 * total) return null;
  return [x / total, y / total];
}

export function tuningEstimate(history, held) {
  if (history.length === 0) return { raw: null, conf: 0 };
  const [x, y] = history.reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
  const agreement = Math.hypot(x, y) / history.length;
  if (agreement < 0.65) return { raw: null, conf: 0 };
  const cents = centsFromAngle(Math.atan2(y, x));
  const nearby = held !== null && Math.abs(Math.sin(angle(cents - held) / 2)) < Math.sin(angle(1) / 2);
  return { raw: nearby ? held : cents, conf: agreement * Math.min(1, history.length / 12) };
}
