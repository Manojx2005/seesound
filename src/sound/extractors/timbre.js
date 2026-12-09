export function spectralCentroid({ spectrum, binHz, power }) {
  if (!power || power <= 1e-12) return null;
  let weighted = 0;
  let total = 0;
  for (let i = Math.ceil(20 / binHz); i < spectrum.length; i += 1) {
    weighted += i * binHz * spectrum[i];
    total += spectrum[i];
  }
  return total > 0 ? weighted / total : null;
}

// Correlation on the native signal. Search coarsely with strided products,
// then refine the first strong local maximum at single-sample resolution.
function correlation(signal, lag, stride) {
  let product = 0;
  let a = 0;
  let b = 0;
  for (let i = lag; i < signal.length; i += stride) {
    const x = signal[i];
    const y = signal[i - lag];
    product += x * y;
    a += x * x;
    b += y * y;
  }
  return a * b > 0 ? product / Math.sqrt(a * b) : 0;
}

export function periodicity({ signal, sampleRate, power }) {
  if (power <= 1e-12) return null;
  const step = Math.max(1, Math.round(sampleRate / 8000));
  const first = Math.max(1, Math.floor(sampleRate / 2000 / step) - 1);
  const last = Math.min(Math.floor(sampleRate / 60 / step), Math.floor(signal.length * 0.8 / step));
  const scores = [];
  for (let i = first; i <= last + 1; i += 1) scores.push(correlation(signal, i * step, step));
  const peak = Math.max(0, ...scores.slice(1, -1));
  const index = scores.findIndex((score, i) =>
    i > 0 && i < scores.length - 1 && score >= Math.max(0.2, peak - 0.045) && score >= scores[i - 1] && score > scores[i + 1]);
  if (index === -1) return null;
  const center = (first + index) * step;
  let lag = center;
  let best = 0;
  for (let i = center - step + 1; i < center + step; i += 1) {
    const r = correlation(signal, i, 1);
    if (r > best) { lag = i; best = r; }
  }
  const left = correlation(signal, lag - 1, 1);
  const right = correlation(signal, lag + 1, 1);
  const curve = left - 2 * best + right;
  const interp = curve < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (left - right) / curve)) : 0;
  return { f0: sampleRate / (lag + interp), r: Math.min(1 - 1e-8, best - 0.25 * (left - right) * interp) };
}

export function harmonicity(frame, period) {
  if (frame.power <= 1e-12) return null;
  if (!period) return { hnr: -20, fraction: 0 };
  const { f0, r } = period;
  let harmonic = 0;
  let total = 0;
  // Use interpolated peak centres to avoid low partials straddling coarse FFT bins.
  for (const { hz, amplitude } of frame.peaks) {
    const multiple = Math.round(hz / f0);
    const energy = amplitude ** 2;
    if (multiple >= 1 && multiple <= 20 && Math.abs(hz - multiple * f0) <= 0.03 * multiple * f0) harmonic += energy;
  }
  for (const magnitude of frame.spectrum) total += magnitude ** 2;
  return { hnr: 10 * Math.log10(r / (1 - r)), fraction: Math.min(1, harmonic * 1.5 / total), f0 };
}

export function richness(frame, period) {
  if (!period) return null;
  const partials = new Float64Array(20);
  for (const { hz, amplitude } of frame.peaks) {
    const multiple = Math.round(hz / period.f0);
    if (multiple < 1 || multiple > 20 || Math.abs(hz - multiple * period.f0) > 0.03 * multiple * period.f0) continue;
    partials[multiple - 1] = Math.max(partials[multiple - 1], amplitude);
  }
  const limit = Math.max(...partials) * 0.01;
  const count = partials.filter((amplitude) => amplitude > 0 && amplitude >= limit).length;
  const [fundamental, second, third, fourth, ...rest] = partials.map((amplitude) => amplitude >= limit ? amplitude : 0);
  const groups = [fundamental, second + third + fourth, rest.reduce((sum, amplitude) => sum + amplitude, 0)];
  const total = groups.reduce((sum, amplitude) => sum + amplitude, 0);
  return total > 0 ? { count, tristimulus: groups.map((amplitude) => amplitude / total) } : null;
}
