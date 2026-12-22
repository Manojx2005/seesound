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

const ROTATION_CACHE = new Map();

function cachedRotations(length) {
  let rotations = ROTATION_CACHE.get(length);
  if (!rotations) {
    rotations = fftRotations(length);
    ROTATION_CACHE.set(length, rotations);
  }
  return rotations;
}

/**
 * Magnitudes (n/2 + 1 bins) of a real signal of power-of-two length n >= 4. Even and odd samples are packed into one
 * complex FFT of half the length, then separated: the same result as a full FFT for about half the work.
 */
export function realMagnitudes(signal, rotations = cachedRotations(signal.length)) {
  const n = signal.length;
  const half = n / 2;
  const re = new Float64Array(half);
  const im = new Float64Array(half);
  for (let i = 0; i < half; i += 1) {
    re[i] = signal[2 * i];
    im[i] = signal[2 * i + 1];
  }
  fft(re, im, rotations);
  const { real, imag } = rotations[n];
  const out = new Float64Array(half + 1);
  out[0] = Math.abs(re[0] + im[0]);
  out[half] = Math.abs(re[0] - im[0]);
  for (let k = 1; k < half; k += 1) {
    const evenRe = (re[k] + re[half - k]) / 2;
    const evenIm = (im[k] - im[half - k]) / 2;
    const oddRe = (im[k] + im[half - k]) / 2;
    const oddIm = (re[half - k] - re[k]) / 2;
    const x = evenRe + oddRe * real[k] - oddIm * imag[k];
    const y = evenIm + oddRe * imag[k] + oddIm * real[k];
    out[k] = Math.sqrt(x * x + y * y);
  }
  return out;
}

/** Magnitude spectrum (n/2 + 1 bins) of a frame times a window of the same power-of-two length. */
export function magnitudeSpectrum(frame, window, rotations) {
  const windowed = new Float64Array(window.length);
  for (let i = 0; i < windowed.length; i += 1) windowed[i] = frame[i] * window[i];
  return realMagnitudes(windowed, rotations);
}
