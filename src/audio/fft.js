// Shared spectral helpers (harmony, notes and beat tracking).

/** Periodic Hann window (matches numpy/transformers window_function default). */
export function hannWindow(length) {
  return Float64Array.from({ length }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / length));
}

const SWAPS = new Map();

/** The pairs of places a radix-2 FFT swaps first, as [i, j, i, j, …]. */
function swapsFor(n) {
  let swaps = SWAPS.get(n);
  if (swaps) return swaps;
  const pairs = [];
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) pairs.push(i, j);
  }
  swaps = Uint32Array.from(pairs);
  SWAPS.set(n, swaps);
  return swaps;
}

/**
 * In-place iterative radix-2 FFT. re/im lengths must be the same power of two. The hottest code of the app: chords, beats
 * and notes all use it, and their limits are tuned on its exact results, so a faster version has to return the same bits.
 */
export function fft(re, im, rotations = null) {
  const n = re.length;
  if (n & (n - 1)) throw new RangeError('FFT size must be a power of two');
  const swaps = swapsFor(n);
  for (let s = 0; s < swaps.length; s += 2) {
    const i = swaps[s];
    const j = swaps[s + 1];
    const tr = re[i];
    re[i] = re[j];
    re[j] = tr;
    const ti = im[i];
    im[i] = im[j];
    im[j] = ti;
  }
  // The first stage turns by nothing, so it only adds and subtracts.
  for (let a = 0; a + 1 < n; a += 2) {
    const tr = re[a + 1];
    const ti = im[a + 1];
    re[a + 1] = re[a] - tr;
    im[a + 1] = im[a] - ti;
    re[a] += tr;
    im[a] += ti;
  }
  const tables = rotations ?? cachedRotations(n);
  for (let size = 4; size <= n; size <<= 1) {
    const half = size >> 1;
    const { real, imag } = tables[size];
    for (let start = 0; start < n; start += size) {
      for (let k = 0, a = start, b = start + half; k < half; k += 1, a += 1, b += 1) {
        const wr = real[k];
        const wi = imag[k];
        const xr = re[b];
        const xi = im[b];
        const tr = xr * wr - xi * wi;
        const ti = xr * wi + xi * wr;
        const ar = re[a];
        const ai = im[a];
        re[b] = ar - tr;
        im[b] = ai - ti;
        re[a] = ar + tr;
        im[a] = ai + ti;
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

const WORK = new Map(); // { re, im } for each length, reused: nothing outside spectrumOf sees them

/** signal (times window, if given) as a magnitude spectrum: see realMagnitudes. */
function spectrumOf(signal, window, n, rotations) {
  const half = n / 2;
  let work = WORK.get(half);
  if (!work) {
    work = { re: new Float64Array(half), im: new Float64Array(half) };
    WORK.set(half, work);
  }
  const { re, im } = work;
  if (window) {
    for (let i = 0, at = 0; i < half; i += 1, at += 2) {
      re[i] = signal[at] * window[at];
      im[i] = signal[at + 1] * window[at + 1];
    }
  } else {
    for (let i = 0, at = 0; i < half; i += 1, at += 2) {
      re[i] = signal[at];
      im[i] = signal[at + 1];
    }
  }
  fft(re, im, rotations);
  const { real, imag } = rotations[n];
  const out = new Float64Array(half + 1);
  out[0] = Math.abs(re[0] + im[0]);
  out[half] = Math.abs(re[0] - im[0]);
  // Bins k and half - k are made of the same two values, so they are worked out together.
  for (let k = 1, m = half - 1; k <= m; k += 1, m -= 1) {
    const evenRe = (re[k] + re[m]) / 2;
    const evenIm = (im[k] - im[m]) / 2;
    const oddRe = (im[k] + im[m]) / 2;
    const oddIm = (re[m] - re[k]) / 2;
    const x = evenRe + oddRe * real[k] - oddIm * imag[k];
    const y = evenIm + oddRe * imag[k] + oddIm * real[k];
    out[k] = Math.sqrt(x * x + y * y);
    const u = evenRe + oddRe * real[m] + oddIm * imag[m];
    const v = oddRe * imag[m] - evenIm - oddIm * real[m];
    out[m] = Math.sqrt(u * u + v * v);
  }
  return out;
}

/**
 * Magnitudes (n/2 + 1 bins) of a real signal of power-of-two length n >= 4. Even and odd samples are packed into one
 * complex FFT of half the length, then separated: the same result as a full FFT for about half the work.
 */
export function realMagnitudes(signal, rotations = cachedRotations(signal.length)) {
  return spectrumOf(signal, null, signal.length, rotations);
}

/** Magnitude spectrum (n/2 + 1 bins) of a frame times a window of the same power-of-two length. */
export function magnitudeSpectrum(frame, window, rotations = cachedRotations(window.length)) {
  return spectrumOf(frame, window, window.length, rotations);
}
