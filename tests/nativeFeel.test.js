// Guards for what makes the page feel like an installed app: the manifest, touch behaviour, and values that hold still.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ICON_SIZES } from '../scripts/lib/arIcons.js';
import { EN as en } from '../src/ui/i18n/en.js';
import { JA as ja } from '../src/ui/i18n/ja.js';

const read = (path) => readFileSync(path, 'utf8');
const app = read('src/styles/app.css');
const pages = read('src/styles/pages.css');

describe('installing', () => {
  const manifest = JSON.parse(read('public/app.webmanifest'));

  test('opens the app on its own, apart from the camera page', () => {
    expect(manifest).toMatchObject({ id: '/', start_url: '/', display: 'standalone' });
    expect(JSON.parse(read('public/ar.webmanifest')).start_url).not.toBe(manifest.start_url);
  });

  test('uses icons the build makes, one of them maskable', () => {
    const pngs = manifest.icons.filter((icon) => icon.type === 'image/png');
    pngs.forEach((icon) => {
      const size = Number(icon.sizes.split('x')[0]);
      expect(ICON_SIZES).toContain(size);
      expect(icon.src).toBe(`/ar-icon-${size}.png`);
    });
    expect(pngs.some((icon) => icon.purpose === 'maskable')).toBe(true);
  });

  test('the page names it, colours the browser to match, and can still be zoomed', () => {
    const html = read('index.html');
    expect(html).toContain('rel="manifest" href="/app.webmanifest"');
    expect(html).toContain(`name="theme-color" content="${manifest.theme_color}"`);
    expect(html).toContain('viewport-fit=cover');
    expect(html).not.toMatch(/user-scalable=no|maximum-scale/);
  });
});

describe('touch', () => {
  test('no pull-to-refresh, tap flash or double-tap zoom', () => {
    expect(app).toMatch(/html, body \{ overscroll-behavior-y: none; \}/); // Chrome reads it from the body
    expect(app).toMatch(/html \{[^}]*-webkit-tap-highlight-color: transparent/);
    expect(app).toMatch(/touch-action: manipulation/);
  });

  test('the header and the dock keep clear of the notch', () => {
    expect(app).toMatch(/--notch: env\(safe-area-inset-top/);
    expect(app).toMatch(/--dock-bottom: calc\([^)]*env\(safe-area-inset-bottom/);
  });
});

test('a longer chord name never moves the beat or the page', () => {
  expect(pages).toMatch(/\.stage-chord \{[^}]*width: 100%/);
  expect(pages).toMatch(/\.stage-facts:has\(\.beat-dots\) \{[^}]*grid-template-columns: calc\(50% - 36px\) 1fr/);
});

test('an error in the dock is read in full', () => {
  expect(app).toMatch(/\.status\[data-tone="error"\] \{[^}]*white-space: normal/);
});

test('the listening errors are said in both languages', () => {
  for (const key of ['error.micBlocked', 'error.noMic', 'error.micBusy', 'error.modelLoad']) {
    expect(en[key]).toBeTruthy();
    expect(ja[key]).toMatch(/[ぁ-ん]/);
  }
});

test('a long artist name ends before the poster on a phone', () => {
  expect(pages).toMatch(/min-height: 781px\) \{ \.stage p \{ max-width: calc\(100vw - 2 \* var\(--page\) - 156px\)/);
});
