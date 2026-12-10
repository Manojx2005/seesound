// Shared spectral helpers (MAEST features, harmony and beat tracking).

/** Periodic Hann window (matches numpy/transformers window_function default). */
export function hannWindow(length) {
  return Float64Array.from({ length }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / length));
}

/** In-place iterative radix-2 FFT. re/im lengths must be the same power of two. */
export function fft(re, im, rotations = null) {
  const n = re.length;
  if (n & (n - 1)) throw new RangeError('FFT size must be a power of two');
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = (-2 * Math.PI) / size;
    const table = rotations?.[size];
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < size / 2; k += 1) {
        const wr = table ? table.real[k] : Math.cos(step * k);
        const wi = table ? table.imag[k] : Math.sin(step * k);
        const a = start + k;
        const b = a + size / 2;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

/** Optional twiddle cache for streams that reuse the same FFT size on every hop. */
export function fftRotations(length) {
  const rotations = {};
  for (let size = 2; size <= length; size <<= 1) {
    const step = (-2 * Math.PI) / size;
    rotations[size] = {
      real: Float64Array.from({ length: size / 2 }, (_, k) => Math.cos(step * k)),
      imag: Float64Array.from({ length: size / 2 }, (_, k) => Math.sin(step * k)),
    };
  }
  return rotations;
}

/** Magnitude spectrum (n/2 + 1 bins) of a frame times a window of the same power-of-two length. */
export function magnitudeSpectrum(frame, window, rotations) {
  const n = window.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i += 1) re[i] = frame[i] * window[i];
  fft(re, im, rotations);
  const bins = n / 2 + 1;
  const out = new Float64Array(bins);
  for (let k = 0; k < bins; k += 1) out[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
  return out;
}
