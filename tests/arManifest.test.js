import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ICON_SIZES } from '../scripts/lib/arIcons.js';

describe('ar.webmanifest', () => {
  it('defines a fullscreen portrait manifest with matching icon sizes', () => {
    const raw = readFileSync(join(process.cwd(), 'public', 'ar.webmanifest'), 'utf8');
    const manifest = JSON.parse(raw);
    expect(manifest.start_url).toBe('/ar.html');
    expect(manifest.display).toBe('fullscreen');
    expect(manifest.orientation).toBe('portrait');
    expect(manifest.theme_color).toBe('#0a0806');
    expect(existsSync(join(process.cwd(), 'public', 'ar-icon.svg'))).toBe(true);

    const pngIcons = manifest.icons.filter((icon) => icon.type === 'image/png');
    expect(pngIcons.length).toBeGreaterThanOrEqual(2);
    for (const icon of pngIcons) {
      const size = Number(icon.sizes.split('x')[0]);
      expect(ICON_SIZES).toContain(size);
      expect(icon.src).toBe(`/ar-icon-${size}.png`);
    }
  });
});
