const mel = (hz) => 2595 * Math.log10(1 + hz / 700);
const bark = (hz) => 13 * Math.atan(0.00076 * hz) + 3.5 * Math.atan((hz / 7500) ** 2);
const edges = [0, 60, 250, 500, 2000, 4000, 6000, Infinity];

export function bandMaps(size, rate) {
  const binHz = rate / size;
  const map = (transform, max) => Array.from({ length: size / 2 + 1 }, (_, bin) =>
    Math.min(23, Math.floor(24 * transform(bin * binHz) / max)));
  return {
    mel: map(mel, mel(rate / 2)),
    bark: map(bark, 24),
    octave: Array.from({ length: size / 2 + 1 }, (_, bin) => edges.findIndex((edge) => edge > bin * binHz) - 1),
  };
}

export function bandEnergies(spectrum, maps) {
  const bands = { mel: new Float64Array(24), bark: new Float64Array(24), octave: new Float64Array(7) };
  for (let i = 1; i < spectrum.length; i += 1) {
    const power = spectrum[i] ** 2;
    bands.mel[maps.mel[i]] += power;
    bands.bark[maps.bark[i]] += power;
    bands.octave[maps.octave[i]] += power;
  }
  return bands;
}
