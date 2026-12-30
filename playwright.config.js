import { defineConfig } from '@playwright/test';
import { CAMERA_Y4M, MIC_WAV } from './e2e/media.js';

const CHROMIUM_ARGS = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  `--use-file-for-fake-video-capture=${CAMERA_Y4M}`,
  `--use-file-for-fake-audio-capture=${MIC_WAV}`,
  '--autoplay-policy=no-user-gesture-required',
];

export const baseConfig = {
  testDir: 'e2e',
  testIgnore: /ar-measure/,
  globalSetup: './e2e/global-setup.js',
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
      testIgnore: /ar-measure|ar-webkit/,
      use: {
        browserName: 'chromium',
        ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
        launchOptions: { args: CHROMIUM_ARGS },
      },
    },
    {
      name: 'webkit',
      testMatch: /(ar-webkit|write-and-colours)\.spec\.js/,
      use: {
        browserName: 'webkit',
        permissions: [],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        hasTouch: true,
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
