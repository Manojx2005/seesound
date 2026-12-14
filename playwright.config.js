import { defineConfig } from '@playwright/test';

const CHROMIUM_ARGS = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  '--autoplay-policy=no-user-gesture-required',
];

export const baseConfig = {
  testDir: 'e2e',
  testIgnore: /ar-measure/,
  outputDir: 'testImages/playwright-results',
  reporter: 'list',
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5199',
    permissions: ['camera', 'microphone'],
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
        launchOptions: { args: CHROMIUM_ARGS },
      },
    },
  ],
  webServer: {
    command: 'npx vite --port 5199 --strictPort',
    url: 'http://localhost:5199/ar.html',
    reuseExistingServer: false,
    timeout: 60_000,
  },
};

export default defineConfig(baseConfig);
