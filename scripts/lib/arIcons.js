// Generates the AR PWA PNG icons in code (binary *.png files are git-ignored) and serves/emits them via Vite.
import { deflateSync } from 'node:zlib';
import { gelColor } from '../../src/visual/stageLight.js';

export const ICON_SIZES = Object.freeze([180, 192, 512]);
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const BG = Object.freeze([10, 8, 6]); // #0a0806 warm stage dark
const FLOOR = Object.freeze([255, 207, 143]); // warm floor light pool

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

/** Standard IEEE 802.3 CRC-32 for PNG chunks. */
export function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, 'ascii');
  const body = Buffer.concat([tag, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([head, body, crc]);
}

/** Encodes a raw RGBA Uint8Array (length = width * height * 4) into a PNG Buffer. */
export function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA colour type
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }
  const compressed = deflateSync(raw, { level: 6 });
  return Buffer.concat([PNG_SIGNATURE, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))]);
}

const parseHex = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const screenBlend = (dst, src, alpha) => Math.round(dst + (255 - dst) * (src / 255) * alpha);

/** Renders a square SeeSound AR icon (warm dark background, C-E-G gel beams, soft floor pool) into RGBA pixels. */
export function drawIcon(size) {
  const rgba = new Uint8Array(size * size * 4);
  const beams = [
    { apex: 0.30, left: 0.14, right: 0.48, rgb: parseHex(gelColor(0, 4)) },
    { apex: 0.50, left: 0.33, right: 0.67, rgb: parseHex(gelColor(4, 4)) },
    { apex: 0.70, left: 0.52, right: 0.86, rgb: parseHex(gelColor(7, 4)) },
  ];
  const topY = 0.14;
  const botY = 0.82;
  for (let py = 0; py < size; py += 1) {
    const ny = (py + 0.5) / size;
    const beamT = (ny - topY) / (botY - topY);
    for (let px = 0; px < size; px += 1) {
      const nx = (px + 0.5) / size;
      let r = BG[0];
      let g = BG[1];
      let b = BG[2];
      if (beamT >= 0 && beamT <= 1) {
        const alpha = 0.75 * (1 - beamT) + 0.05 * beamT;
        for (const beam of beams) {
          const x0 = beam.apex + (beam.left - beam.apex) * beamT;
          const x1 = beam.apex + (beam.right - beam.apex) * beamT;
          if (nx >= x0 && nx <= x1) {
            r = screenBlend(r, beam.rgb[0], alpha);
            g = screenBlend(g, beam.rgb[1], alpha);
            b = screenBlend(b, beam.rgb[2], alpha);
          }
        }
      }
      const dx = (nx - 0.5) / 0.34;
      const dy = (ny - 0.82) / 0.065;
      const dist2 = dx * dx + dy * dy;
      if (dist2 < 1) {
        const floorAlpha = 0.45 * (1 - dist2);
        r = screenBlend(r, FLOOR[0], floorAlpha);
        g = screenBlend(g, FLOOR[1], floorAlpha);
        b = screenBlend(b, FLOOR[2], floorAlpha);
      }
      const offset = (py * size + px) * 4;
      rgba[offset] = r;
      rgba[offset + 1] = g;
      rgba[offset + 2] = b;
      rgba[offset + 3] = 255;
    }
  }
  return rgba;
}

/** Vite plugin that serves /ar-icon-<size>.png in dev/preview and emits them into dist/ on build. */
export function arIconsPlugin() {
  const cache = new Map();
  const iconPng = (size) => {
    if (!cache.has(size)) cache.set(size, encodePng(size, size, drawIcon(size)));
    return cache.get(size);
  };

  function middleware(req, res, next) {
    const match = /^\/ar-icon-(\d+)\.png(?:\?.*)?$/.exec(req.url ?? '');
    const size = match ? Number(match[1]) : 0;
    if (!ICON_SIZES.includes(size)) return next();
    const buf = iconPng(size);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.end(buf);
    return undefined;
  }

  return {
    name: 'seesound-ar-icons',
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
    generateBundle() {
      for (const size of ICON_SIZES) {
        this.emitFile({ type: 'asset', fileName: `ar-icon-${size}.png`, source: iconPng(size) });
      }
    },
  };
}
