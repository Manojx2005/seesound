import { inflateSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { ICON_SIZES, arIconsPlugin, crc32, drawIcon, encodePng } from '../scripts/lib/arIcons.js';

function readChunks(png) {
  const chunks = [];
  let offset = 8;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    const data = png.subarray(offset + 8, offset + 8 + length);
    const crc = png.readUInt32BE(offset + 8 + length);
    chunks.push({ type, data, crc });
    offset += 12 + length;
  }
  return chunks;
}

describe('arIcons PNG generator', () => {
  it('encodes a valid RGBA PNG with warm dark background and brighter coloured beams', () => {
    const size = 64;
    const png = encodePng(size, size, drawIcon(size));
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

    const chunks = readChunks(png);
    const ihdr = chunks.find((c) => c.type === 'IHDR');
    expect(ihdr.data.readUInt32BE(0)).toBe(size);
    expect(ihdr.data.readUInt32BE(4)).toBe(size);
    expect(ihdr.data[8]).toBe(8);
    expect(ihdr.data[9]).toBe(6);
    expect(crc32(Buffer.concat([Buffer.from('IHDR'), ihdr.data]))).toBe(ihdr.crc);

    const idat = chunks.find((c) => c.type === 'IDAT');
    const raw = inflateSync(idat.data);
    const stride = size * 4 + 1;
    // Top-left corner pixel (0, 0) should be pure background #0a0806
    expect([raw[1], raw[2], raw[3], raw[4]]).toEqual([10, 8, 6, 255]);
    // Centre pixel (32, 24) falls inside the middle beam and must be brighter than background
    const mid = 24 * stride + 1 + 32 * 4;
    expect(raw[mid] + raw[mid + 1] + raw[mid + 2]).toBeGreaterThan(10 + 8 + 6 + 100);
  });

  it('serves known icon sizes in Vite dev/preview middleware and emits all sizes on build', () => {
    const plugin = arIconsPlugin();
    let middleware;
    plugin.configureServer({ middlewares: { use: (fn) => { middleware = fn; } } });

    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end: vi.fn() };
    const next = vi.fn();
    middleware({ url: '/ar-icon-192.png' }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.headers['Content-Type']).toBe('image/png');
    expect(res.end).toHaveBeenCalledTimes(1);
    expect(Buffer.isBuffer(res.end.mock.calls[0][0])).toBe(true);

    const next2 = vi.fn();
    middleware({ url: '/ar-icon-999.png' }, res, next2);
    expect(next2).toHaveBeenCalledTimes(1);

    let previewMiddleware;
    plugin.configurePreviewServer({ middlewares: { use: (fn) => { previewMiddleware = fn; } } });
    expect(typeof previewMiddleware).toBe('function');

    const emitted = [];
    plugin.generateBundle.call({ emitFile: (asset) => emitted.push(asset) });
    expect(emitted.map((a) => a.fileName)).toEqual(ICON_SIZES.map((s) => `ar-icon-${s}.png`));
  });
});
