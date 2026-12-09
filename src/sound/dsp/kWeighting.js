// BS.1770 Annex 1 biquads, retuned with the De Man bilinear-transform design.
export function kWeighting(rate) {
  const k = Math.tan(Math.PI * 1681.974450955533 / rate);
  const q = 0.7071752369554196;
  const hi = 10 ** (3.999843853973347 / 20);
  const mid = hi ** 0.4996667741545416;
  const divisor = 1 + k / q + k * k;
  const shelf = [
    (hi + mid * k / q + k * k) / divisor, 2 * (k * k - hi) / divisor,
    (hi - mid * k / q + k * k) / divisor, 2 * (k * k - 1) / divisor, (1 - k / q + k * k) / divisor,
  ];
  const r = Math.tan(Math.PI * 38.13547087602444 / rate);
  const d = 1 + r / 0.5003270373238773 + r * r;
  return [shelf, [1, -2, 1, 2 * (r * r - 1) / d, (1 - r / 0.5003270373238773 + r * r) / d]];
}

function biquad([b0, b1, b2, a1, a2]) {
  let z1 = 0;
  let z2 = 0;
  return (x) => {
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;
    return y;
  };
}

export function createKFilter(rate) {
  const [shelf, highpass] = kWeighting(rate).map(biquad);
  return (x) => highpass(shelf(x));
}

export function weightingPower(filters, radians) {
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  const magnitude = (a, b, d) => (a + b * c + d * (2 * c * c - 1)) ** 2 + (s * (b + 2 * d * c)) ** 2;
  return filters.reduce((gain, [b0, b1, b2, a1, a2]) => gain * magnitude(b0, b1, b2) / magnitude(1, a1, a2), 1);
}
