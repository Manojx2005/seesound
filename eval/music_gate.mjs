// Music or noise? Runs audio files through the AR view's harmony tracker and music detector and reports, per clip,
// how much of the time it counts as music and how soon music is first recognised.
//   node eval/music_gate.mjs <folder>
// Clips whose names start with "music" should count as music; everything else (speech, babble, noise, claps)
// should not. Needs ffmpeg on the PATH to decode.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHarmonyTracker } from '../src/harmony/tracker.js';
import { MUSIC_GATE, createMusicDetector } from '../src/ar/musicDetector.js';

const SAMPLE_RATE = 44100;
const CHUNK = 2048; // like the capture worklet
const SETTLE_SECONDS = 3; // the first window is still filling: not scored

function decode(file) {
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
}

/** Per clip: share of chord frames judged music after the settle time, first time judged music, and share percentiles. */
export function judgeClip(samples, gate = MUSIC_GATE) {
  const tracker = createHarmonyTracker({ sampleRate: SAMPLE_RATE });
  const detector = createMusicDetector(gate);
  let frames = 0;
  let musicFrames = 0;
  let firstOn = null;
  const clears = [];
  const holds = [];
  for (let i = 0; i < samples.length; i += CHUNK) {
    const chunk = samples.subarray(i, i + CHUNK);
    detector.hear(chunk);
    for (const event of tracker.push(chunk)) {
      const isMusic = detector.push(event);
      if (event.type !== 'chord') continue;
      if (isMusic && firstOn === null) firstOn = event.time;
      if (event.time < SETTLE_SECONDS) continue;
      frames += 1;
      if (isMusic) musicFrames += 1;
      clears.push(detector.shares().clear);
      holds.push(detector.shares().hold);
    }
  }
  const pct = (values, p) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0;
  };
  return {
    musicShare: frames ? musicFrames / frames : 0,
    firstOn,
    clear: { p10: pct(clears, 0.1), p50: pct(clears, 0.5), p90: pct(clears, 0.9) },
    hold: { p10: pct(holds, 0.1), p50: pct(holds, 0.5), p90: pct(holds, 0.9) },
  };
}

function main(folder) {
  const files = readdirSync(folder).filter((f) => /\.(wav|mp3|m4a|flac)$/i.test(f)).sort();
  if (files.length === 0) throw new Error(`no audio files in ${folder}`);
  const f2 = (v) => v.toFixed(2);
  console.log('clip'.padEnd(34), 'want ', 'music%', 'first-on', 'clear p10/50/90 ', 'hold p10/50/90');
  let wrong = 0;
  for (const file of files) {
    const want = file.startsWith('music') ? 'music' : 'noise';
    const r = judgeClip(decode(join(folder, file)));
    const isWrong = want === 'music' ? r.musicShare < 0.8 : r.musicShare > 0.05;
    if (isWrong) wrong += 1;
    console.log(file.padEnd(34), want, `${(r.musicShare * 100).toFixed(0).padStart(5)}%`, (r.firstOn === null ? '—' : `${r.firstOn.toFixed(1)}s`).padStart(8),
      ` ${f2(r.clear.p10)}/${f2(r.clear.p50)}/${f2(r.clear.p90)}  `, `${f2(r.hold.p10)}/${f2(r.hold.p50)}/${f2(r.hold.p90)}`, isWrong ? '  ✗' : '');
  }
  console.log(`\n${files.length - wrong}/${files.length} clips judged right (music ≥ 80 % of the time, noise ≤ 5 %).`);
}

if (process.argv[2]) main(process.argv[2]);
