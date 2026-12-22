// The chord network's forward and backward pass on flat Float32Arrays, for training in plain JavaScript.
// Shape as src/sound/harmony/chordModel.js: one layer shared by the window's frames, two hidden layers, 37 logits.

/** out[n × rows] = x[n × cols] · wᵀ + b, four rows at a time (about three times faster than one by one). */
function dense(p, { rows, cols, w, b }, x, n, out, relu) {
  for (let s = 0; s < n; s += 1) {
    const at = s * cols;
    const to = s * rows;
    let r = 0;
    for (; r + 3 < rows; r += 4) {
      const w0 = w + r * cols; const w1 = w0 + cols; const w2 = w1 + cols; const w3 = w2 + cols;
      let a0 = p[b + r]; let a1 = p[b + r + 1]; let a2 = p[b + r + 2]; let a3 = p[b + r + 3];
      for (let c = 0; c < cols; c += 1) {
        const v = x[at + c];
        a0 += p[w0 + c] * v; a1 += p[w1 + c] * v; a2 += p[w2 + c] * v; a3 += p[w3 + c] * v;
      }
      out[to + r] = a0; out[to + r + 1] = a1; out[to + r + 2] = a2; out[to + r + 3] = a3;
    }
    for (; r < rows; r += 1) {
      const wr = w + r * cols;
      let a = p[b + r];
      for (let c = 0; c < cols; c += 1) a += p[wr + c] * x[at + c];
      out[to + r] = a;
    }
    if (relu) for (r = to; r < to + rows; r += 1) if (out[r] < 0) out[r] = 0;
  }
}

/** Adds this layer's gradient for output error `d` to g; with dx, also writes the error of its input. */
function denseBack(p, g, { rows, cols, w, b }, x, n, d, dx) {
  if (dx) dx.fill(0, 0, n * cols);
  for (let s = 0; s < n; s += 1) {
    const at = s * cols;
    for (let r = 0; r < rows; r += 1) {
      const e = d[s * rows + r];
      if (e === 0) continue; // a unit that was off
      const wr = w + r * cols;
      g[b + r] += e;
      if (dx) for (let c = 0; c < cols; c += 1) { g[wr + c] += e * x[at + c]; dx[at + c] += e * p[wr + c]; }
      else for (let c = 0; c < cols; c += 1) g[wr + c] += e * x[at + c];
    }
  }
}

/** Working memory and passes for batches of up to `max` windows. layout: weights.mjs layoutOf(). */
export function createNet(layout, max) {
  const { window, layers } = layout;
  const outs = layers.map(({ rows }, i) => new Float32Array(max * rows * (i === 0 ? window : 1)));
  const errors = layers.map(({ rows }, i) => new Float32Array(max * rows * (i === 0 ? window : 1)));
  const last = layers.length - 1;
  const classes = layers[last].rows;
  return {
    classes,
    /** Logits of n windows (x: n × window × width). The array is reused by the next call. */
    forward(p, x, n) {
      dense(p, layers[0], x, n * window, outs[0], true);
      for (let i = 1; i <= last; i += 1) dense(p, layers[i], outs[i - 1], n, outs[i], i < last);
      return outs[last];
    },
    /** Adds to g the gradient for dLogits (n × classes) of the windows just passed forward. */
    backward(p, g, x, n, dLogits) {
      let d = dLogits;
      for (let i = last; i >= 1; i -= 1) {
        denseBack(p, g, layers[i], outs[i - 1], n, d, errors[i - 1]);
        d = errors[i - 1];
        const size = n * outs[i - 1].length / max;
        for (let k = 0; k < size; k += 1) if (outs[i - 1][k] <= 0) d[k] = 0;
      }
      denseBack(p, g, layers[0], x, n * window, d, null);
    },
  };
}

export function softmaxRows(logits, n, classes, out) {
  for (let s = 0; s < n; s += 1) {
    const at = s * classes;
    let max = -Infinity;
    for (let c = 0; c < classes; c += 1) max = Math.max(max, logits[at + c]);
    let total = 0;
    for (let c = 0; c < classes; c += 1) { out[at + c] = Math.exp(logits[at + c] - max); total += out[at + c]; }
    for (let c = 0; c < classes; c += 1) out[at + c] /= total;
  }
  return out;
}

/**
 * Loss of n windows and its gradient by logits (into d): cross-entropy on the label where there is one, plus distil[s] ×
 * the distance (KL) from the teacher's probabilities, labelled or not. Both are divided by `total`, the whole batch.
 */
export function lossAndError(probs, labels, teacher, n, classes, { distil, total }, d) {
  let loss = 0;
  for (let s = 0; s < n; s += 1) {
    const at = s * classes;
    const label = labels[s];
    const pull = distil[s];
    if (label >= 0) loss -= Math.log(Math.max(1e-12, probs[at + label]));
    for (let c = 0; c < classes; c += 1) {
      const q = probs[at + c];
      let e = label >= 0 ? q - (c === label ? 1 : 0) : 0;
      if (pull) {
        const t = teacher[at + c];
        e += pull * (q - t);
        if (t > 0) loss += pull * t * Math.log(Math.max(1e-12, t) / Math.max(1e-12, q));
      }
      d[at + c] = e / total;
    }
  }
  return loss / total;
}
