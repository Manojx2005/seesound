import { useEffect, useState } from 'react';

const SIDE = 192;
const SAMPLE_MS = 110;

// A low-resolution copy for following the torso between full model scans.
export function motionReader() {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return (video) => {
    if (!ctx?.getImageData || !video?.videoWidth || !video.videoHeight || video.readyState < 2) return null;
    const scale = SIDE / Math.max(video.videoWidth, video.videoHeight);
    const w = Math.round(video.videoWidth * scale);
    const h = Math.round(video.videoHeight * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.drawImage(video, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  };
}

// Match a sparse patch of clothing, ignoring the head and the lower legs.
// Leave the last position alone for blank frames, occlusions and uncertain matches.
export function moveBody(target, before, after, radius = 6) {
  const [x, y, w, h] = target.box;
  const { width, height, data } = before;
  if (width !== after.width || height !== after.height || w * width < 3 || h * height < 6) return target;
  const stride = Math.max(1, Math.floor(Math.max(w * width, h * height) / 15));
  const left = Math.floor((x + w * 0.09) * width);
  const right = Math.ceil((x + w * 0.91) * width);
  const top = Math.floor((y + h * 0.2) * height);
  const bottom = Math.ceil((y + h * 0.71) * height);
  const samples = [];
  let min = 255;
  let max = 0;
  for (let row = top; row < bottom; row += stride) {
    for (let col = left; col < right; col += stride) {
      const index = (row * width + col) * 4 + 1;
      samples.push(index);
      min = Math.min(min, data[index]);
      max = Math.max(max, data[index]);
    }
  }
  if (max - min < 16) return target;
  let best = Infinity;
  let stationary = Infinity;
  let dx = 0;
  let dy = 0;
  for (let v = Math.max(-radius, -top); v <= Math.min(radius, height - bottom); v++) {
    for (let u = Math.max(-radius, -left); u <= Math.min(radius, width - right); u++) {
      const offset = 4 * (v * width + u);
      let sum = 0;
      for (const index of samples) sum += Math.abs(data[index] - after.data[index + offset]);
      const cost = sum / samples.length + 0.65 * (Math.abs(u) + Math.abs(v));
      if (!u && !v) stationary = cost;
      if (cost < best) { best = cost; dx = u; dy = v; }
    }
  }
  if (best > 32 || best + 2 >= stationary * 0.9) return target;
  const nx = Math.max(0, Math.min(1 - w, x + dx / width));
  const ny = Math.max(0, Math.min(1 - h, y + dy / height));
  return { ...target, box: [nx, ny, w, h] };
}

// Sample a small patch of the shirt from the detector frame. Freeze it until the next
// scan so a passing person cannot immediately replace the track's colour.
export function torsoColor({ box: [x, y, w, h] }, frame) {
  const rgb = [0, 0, 0];
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const col = Math.floor((x + w * (0.32 + i * 0.12)) * frame.width);
      const row = Math.floor((y + h * (0.28 + j * 0.07)) * frame.height);
      const offset = 4 * (row * frame.width + col);
      for (let c = 0; c < 3; c++) rgb[c] += frame.data[offset + c] / 16;
    }
  }
  return rgb;
}

export function useBodyMotion(videoRef, players) {
  const [motion, setMotion] = useState(null);
  useEffect(() => {
    if (!players.frame || !players.targets.length) return;
    const read = motionReader();
    let previous = players.frame;
    let targets = players.targets.map((p) => ({ ...p, shirt: torsoColor(p, previous) }));
    setMotion({ players, targets });
    let lastTime = -1;
    const tick = () => {
      const video = videoRef.current;
      if (!video || document.hidden || video.currentTime === lastTime) return;
      lastTime = video.currentTime;
      const current = read(video);
      if (!current) return;
      const radius = previous === players.frame ? 10 : 6;
      const next = targets.map((target, i) => i < 12 ? moveBody(target, previous, current, radius) : target);
      previous = current;
      if (next.some((target, i) => target !== targets[i])) {
        targets = next;
        setMotion({ players, targets });
      }
    };
    tick();
    const timer = setInterval(tick, SAMPLE_MS);
    return () => clearInterval(timer);
  }, [videoRef, players]);
  return motion?.players === players ? motion.targets : players.targets;
}
