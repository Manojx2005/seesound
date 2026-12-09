import { clicks, seededNoise, tone } from './synthetic.js';

const seconds = 9;
const offset = .18;

const times = (bpm) => Array.from({ length: Math.ceil((seconds - offset) * bpm / 60) }, (_, i) => offset + i * 60 / bpm);

function drums(beats, rate, { accents = [], extra = [], bed = false } = {}) {
  const audio = bed ? tone(220, seconds, rate, .035) : new Float32Array(seconds * rate);
  const random = seededNoise(971);
  const accentEnergy = [];
  const humanTiming = [0, .013, -.019, .007, -.011, .016, -.006, .005];
  const transients = beats.map((t, i) => ({
    t: t + (bed ? humanTiming[i % humanTiming.length] : 0), level: accents[i % accents.length] ?? .7, beat: true,
  }));
  for (const t of extra) transients.push({ t, level: .24, beat: false });
  for (const { t, level, beat } of transients) {
    const length = Math.floor(rate * (beat ? .055 : .032));
    const start = Math.floor(t * rate);
    let power = 0;
    for (let n = 0; n < length && n + start < audio.length; n += 1) {
      const time = n / rate;
      const bass = beat ? .32 * Math.sin(2 * Math.PI * (66 * time - 160 * time ** 2)) : 0;
      const sample = level * Math.exp(-time * (beat ? 110 : 150)) * (.68 * random() + bass);
      audio[start + n] += sample;
      power += sample ** 2;
    }
    if (beat) accentEnergy.push(Math.sqrt(power / length));
  }
  return { samples: audio, accentEnergy };
}

export function rhythmCases(rate = 48000, select = () => true) {
  const dry = [60, 75, 90, 110, 120, 140, 160, 180].map((bpm) => ({
    id: 'click-' + bpm, bpm, beats: times(bpm), render: () => ({ samples: clicks(bpm, seconds, rate, .7, offset) }),
  }));
  const beats = times(120);
  const accents = [.72, .55, .65, .49, .70, .60, .50, .64];
  const extra = beats.filter((_, i) => i % 3 !== 1).map((t) => t + 1 / 6).filter((t) => t < seconds);
  const alternate = times(160);
  return [
    ...dry,
    { id: 'strong-level-80', bpm: 80, beats: alternate.filter((_, i) => i % 2 === 0),
      render: () => drums(alternate, rate, { accents: [.72, .16] }) },
    { id: 'straight-drums', bpm: 120, beats, accents, render: () => drums(beats, rate, { accents, bed: true }) },
    { id: 'syncopated-drums', bpm: 120, beats, render: () => drums(beats, rate, { extra, bed: true }) },
    { id: 'pad', bpm: null, beats: [], render: () => ({ samples: tone(220, seconds, rate, .17) }) },
  ].filter(({ id }) => select(id)).map(({ render, ...clip }) => ({ ...clip, ...render() }));
}
