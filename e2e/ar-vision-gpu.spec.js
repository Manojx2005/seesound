import { expect, test } from '@playwright/test';

// Some phones keep running a loop for pixels that have already left it, in blocks of 8 by 8. The looks must not care:
// with every early way out taken away, the picture has to stay the same.
test('the looks draw the same picture when finished pixels keep running', async ({ page }) => {
  await page.goto('/ar.html');
  const worst = await page.evaluate(async () => {
    const [{ FRAGMENTS }, { createVisionRenderer }, { createSongGrowth }] = await Promise.all(
      ['/src/ar/vision/visionShader.js', '/src/ar/vision/visionRenderer.js', '/src/ar/vision/songGrowth.js'].map((path) => import(/* @vite-ignore */ path)));
    const growth = createSongGrowth();
    for (let i = 0, now = 0; i < 30; i += 1) {
      growth.hear({ root: [1, 8, 5, 10][(i >> 2) & 3], quality: 'major' }, { pc: (i * 5) % 12, midi: 60 + ((i * 7) % 24) });
      for (let k = 0; k < 40; k += 1) growth.step(now += 16, true);
    }
    const paint = async (look, beat, isEndless) => {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
      const source = gl.shaderSource.bind(gl);
      if (isEndless) gl.shaderSource = (shader, text) => source(shader, text.replace(/\b(?:break|continue);/g, ';'));
      const renderer = createVisionRenderer(canvas);
      const frame = { view: [384, 728], dpr: 512 / 728, spot: [0.5, 0.27], time: 3, beat, pulse: 0.3, isFlashOn: true, amount: 1, growth, shape: { petals: 6, point: 0, seed: 3 } };
      while (!renderer.draw(look, frame)) await new Promise(requestAnimationFrame);
      const pixels = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    const share = {};
    for (const look of Object.keys(FRAGMENTS)) {
      for (const beat of [5.4, 24.6]) {
        const [a, b] = [await paint(look, beat, false), await paint(look, beat, true)];
        let changed = 0;
        for (let i = 0; i < a.length; i += 1) if (Math.abs(a[i] - b[i]) > 12) changed += 1;
        share[`${look} ${beat}`] = changed / a.length;
      }
    }
    return share;
  });
  for (const [look, changed] of Object.entries(worst)) expect(changed, look).toBeLessThan(0.0005);
});
