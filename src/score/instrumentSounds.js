// The app's own instruments, for the example of a score: made here from sine waves and a plucked string, so nothing is downloaded.
const STRING_SECONDS = 3; // how long a plucked string rings
const PLUCK_LEVEL = 0.5;
const RELEASE = 0.08;

// overtones: the strength of each harmonic; decay: seconds until it is nearly gone (null: held); attack: seconds to full strength.
const TONES = Object.freeze({
  piano: { overtones: [1, 0.55, 0.3, 0.2, 0.12, 0.08, 0.05, 0.03], attack: 0.004, decay: 2.2, level: 0.3 },
  bowed: { overtones: [0.55, 1, 0.8, 0.6, 0.5, 0.4, 0.25, 0.2, 0.15, 0.1], attack: 0.08, decay: null, level: 0.13, vibrato: 5 },
  blown: { overtones: [1, 0.3, 0.16, 0.06, 0.03], attack: 0.05, decay: null, level: 0.2, vibrato: 3 },
  brass: { overtones: [0.7, 1, 0.8, 0.6, 0.4, 0.25, 0.15], attack: 0.04, decay: null, level: 0.13 },
});

const NAMES = [
  ['plucked', /guitar|ギター|gtr|ukulele|ウクレレ|bass guitar|electric bass|ベース|harp|ハープ|mandolin|banjo|箏|琴/i],
  ['bowed', /violin|viola|cello|contrabass|double ?bass|fiddle|strings|バイオリン|ヴァイオリン|ビオラ|ヴィオラ|チェロ|コントラバス|弦楽/i],
  ['brass', /trumpet|trombone|horn|tuba|sax|トランペット|トロンボーン|ホルン|チューバ|サックス/i],
  ['blown', /flute|oboe|clarinet|bassoon|recorder|piccolo|voice|vocal|soprano|alto|tenor|フルート|オーボエ|クラリネット|リコーダー|歌|ボーカル/i],
  ['piano', /piano|keyboard|organ|celesta|ピアノ|オルガン|キーボード/i],
];

/** Which of the sounds here is nearest to a part's instrument, from its name. */
export const soundOf = (name, fallback = 'piano') => NAMES.find(([, names]) => names.test(name ?? ''))?.[0] ?? fallback;

const hzOf = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** A plucked string after Karplus and Strong: a burst of noise going round in a loop as long as one wave. */
export function pluckedString(midi, rate, seconds = STRING_SECONDS) {
  const period = rate / hzOf(midi);
  const size = Math.floor(period);
  const line = Float32Array.from({ length: size + 1 }, () => Math.random() * 2 - 1);
  const damping = 0.001 ** (1 / (hzOf(midi) * seconds));
  const out = new Float32Array(Math.ceil(rate * seconds));
  const mix = period - size;
  let low = 0;
  let at = 0;
  for (let i = 0; i < out.length; i += 1) {
    const next = (at + 1) % (size + 1);
    const value = line[next] * mix + line[(at + 2) % (size + 1)] * (1 - mix);
    low = 0.5 * value + 0.5 * low + (value - low) * 0.25;
    out[i] = line[at];
    line[at] = low * damping;
    at = next;
  }
  return out;
}

/** play(sound, midi, at, seconds) sounds one note on an AudioContext's clock; stop() silences everything at once. */
export function createSounds(ctx) {
  const waves = new Map();
  const strings = new Map();
  const out = ctx.createDynamicsCompressor(); // many notes together must not distort
  out.connect(ctx.destination);
  let sounding = new Set();

  function waveOf(sound) {
    if (!waves.has(sound)) {
      const { overtones } = TONES[sound];
      waves.set(sound, ctx.createPeriodicWave(new Float32Array(overtones.length + 1), Float32Array.from([0, ...overtones])));
    }
    return waves.get(sound);
  }

  function stringOf(midi) {
    if (!strings.has(midi)) {
      const samples = pluckedString(midi, ctx.sampleRate);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      strings.set(midi, buffer);
    }
    return strings.get(midi);
  }

  function start(source, gain, at, end) {
    source.connect(gain).connect(out);
    source.start(at);
    source.stop(end);
    sounding.add(source);
    source.onended = () => { sounding.delete(source); gain.disconnect(); };
  }

  return {
    play(sound, midi, at, seconds) {
      const gain = ctx.createGain();
      if (sound === 'plucked') {
        const source = ctx.createBufferSource();
        source.buffer = stringOf(midi);
        gain.gain.setValueAtTime(PLUCK_LEVEL, at);
        const end = at + Math.max(seconds, 0.3);
        gain.gain.setTargetAtTime(0, end, RELEASE);
        start(source, gain, at, end + RELEASE * 5);
        return;
      }
      const tone = TONES[sound];
      const source = ctx.createOscillator();
      source.setPeriodicWave(waveOf(sound));
      source.frequency.value = hzOf(midi);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(tone.level, at + tone.attack);
      if (tone.decay) gain.gain.setTargetAtTime(0, at + tone.attack, tone.decay / 3);
      gain.gain.setTargetAtTime(0, at + Math.max(seconds, tone.attack * 2), RELEASE);
      if (tone.vibrato) {
        const wobble = ctx.createOscillator();
        const depth = ctx.createGain();
        wobble.frequency.value = 5.4;
        depth.gain.setValueAtTime(0, at);
        depth.gain.linearRampToValueAtTime(tone.vibrato, at + 0.4);
        wobble.connect(depth).connect(source.detune);
        wobble.start(at);
        wobble.stop(at + seconds + RELEASE * 6);
      }
      start(source, gain, at, at + seconds + RELEASE * 6);
    },
    stop() {
      sounding.forEach((source) => { try { source.stop(); } catch { /* it had not begun */ } });
      sounding = new Set();
    },
  };
}
