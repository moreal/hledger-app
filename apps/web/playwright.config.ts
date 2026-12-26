import { defineConfig } from '@playwright/test';

const port = 6007;

export default defineConfig({
  testDir: 'visual',
  outputDir: 'node_modules/.tmp/visual-results',
  snapshotPathTemplate: '{testDir}/baselines/{projectName}/{testFileName}/{arg}-{platform}{ext}',
  reporter: 'list',
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: true,
  timeout: 90_000,
  expect: { toHaveScreenshot: { maxDiffPixels: 0 } },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    browserName: 'chromium',
    colorScheme: 'light',
    contextOptions: { reducedMotion: 'reduce' },
    deviceScaleFactor: 1,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 } } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
  ],
  webServer: {
    command: `yarn vite preview --outDir dist --host 127.0.0.1 --port ${port} --strictPort`,
    reuseExistingServer: !process.env.CI,
    url: `http://127.0.0.1:${port}/`,
  },
});
