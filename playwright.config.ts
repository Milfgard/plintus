import { defineConfig, devices } from '@playwright/test';

/**
 * Проверка в браузере: `npm run test:e2e`. Тесты идут против продакшен-сборки
 * (`vite build` + `vite preview`), то есть проверяют и то, что сборка отдаёт арт и шрифты.
 * Если Chromium для Playwright не установлен, можно взять установленный Edge:
 * PLAYWRIGHT_CHANNEL=msedge npm run test:e2e
 */
const PORT = 4317;
const channel = process.env['PLAYWRIGHT_CHANNEL'];
/**
 * Headless Chromium рисует WebGL программно (SwiftShader): сцена Pixi идёт на 10–30 кадрах,
 * главный поток занят, и каждый шаг теста ждёт. На Windows включаем аппаратный ANGLE/D3D11.
 */
const gpuArgs = process.platform === 'win32' ? ['--use-angle=d3d11', '--ignore-gpu-blocklist'] : [];

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.spec.ts',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  outputDir: 'test-results',
  use: {
    ...devices['Desktop Chrome'],
    ...(channel === undefined ? {} : { channel }),
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor: 1,
    launchOptions: { args: gpuArgs },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
