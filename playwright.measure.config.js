import { defineConfig } from '@playwright/test';
import { baseConfig } from './playwright.config.js';

export default defineConfig({
  ...baseConfig,
  testMatch: /ar-measure\.spec\.js/,
  testIgnore: [],
  timeout: 240_000,
  use: {
    ...baseConfig.use,
    baseURL: 'http://localhost:5198',
  },
  projects: [
    {
      ...baseConfig.projects[0],
      testIgnore: [],
    },
  ],
  webServer: {
    command: 'npx vite build && npx vite preview --port 5198 --strictPort',
    url: 'http://localhost:5198/ar.html',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
