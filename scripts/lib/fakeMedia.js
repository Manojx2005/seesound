// Generates synthetic PCM WAV and YUV4MPEG2 (.y4m) media files in pure JS for Chromium fake-media e2e tests.

const clampByte = (value, lo = 0, hi = 255) => Math.max(lo, Math.min(hi, Math.round(value)));

/** Encodes mono Float32 PCM samples [-1, 1] into a 16-bit little-endian RIFF WAV Buffer. */
export function encodeWav(samples, sampleRate = 48000) {
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM subchunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, Number.isFinite(samples[i]) ? samples[i] : 0));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

/** Converts an RGBA Uint8Array (width x height, even dimensions) to planar I420 (YUV 4:2:0, BT.601). */
export function rgbaToI420(rgba, width, height) {
  const ySize = width * height;
  const uvWidth = width >> 1;
  const uvHeight = height >> 1;
  const uvSize = uvWidth * uvHeight;
  const out = new Uint8Array(ySize + uvSize * 2);
  const uOffset = ySize;
  const vOffset = ySize + uvSize;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      out[y * width + x] = clampByte(16 + (65.481 * r + 128.553 * g + 24.966 * b) / 255, 16, 235);
    }
  }
  for (let cy = 0; cy < uvHeight; cy += 1) {
    for (let cx = 0; cx < uvWidth; cx += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < 2; dy += 1) {
        for (let dx = 0; dx < 2; dx += 1) {
          const idx = ((cy * 2 + dy) * width + (cx * 2 + dx)) * 4;
          r += rgba[idx];
          g += rgba[idx + 1];
          b += rgba[idx + 2];
        }
      }
      r *= 0.25;
      g *= 0.25;
      b *= 0.25;
      const pos = cy * uvWidth + cx;
      out[uOffset + pos] = clampByte(128 + (-37.797 * r - 74.203 * g + 112 * b) / 255, 16, 240);
      out[vOffset + pos] = clampByte(128 + (112 * r - 93.786 * g - 18.214 * b) / 255, 16, 240);
    }
  }
  return out;
}

/** Wraps an I420 frame into a YUV4MPEG2 (.y4m) stream repeating the frame `frames` times at 30 fps. */
export function encodeY4m(i420, width, height, frames = 10) {
  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F30:1 Ip A1:1 C420\n`, 'ascii');
  const frameTag = Buffer.from('FRAME\n', 'ascii');
  const frameBuf = Buffer.from(i420.buffer, i420.byteOffset, i420.byteLength);
  const parts = [header];
  for (let i = 0; i < frames; i += 1) {
    parts.push(frameTag, frameBuf);
  }
  return Buffer.concat(parts);
}

/** Generates a warm dark stage-like RGBA fallback frame when no concert test photo is available. */
export function syntheticFrame(width, height) {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const ny = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x += 1) {
      const nx = x / Math.max(1, width - 1);
      const idx = (y * width + x) * 4;
      rgba[idx] = clampByte(24 + 58 * (1 - ny) + 20 * nx);
      rgba[idx + 1] = clampByte(18 + 38 * (1 - ny));
      rgba[idx + 2] = clampByte(14 + 22 * ny);
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}
