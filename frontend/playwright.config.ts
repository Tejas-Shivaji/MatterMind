import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  retries: 0,
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:15229',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
    launchOptions: {
      args: [
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--use-gl=angle',
        '--use-angle=swiftshader',
      ],
    },
  },
  webServer: process.env.PLAYWRIGHT_EXTERNAL_SERVERS
    ? undefined
    : [
        {
          command:
            '.\\.venv\\Scripts\\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 18129',
          cwd: '../backend',
          url: 'http://127.0.0.1:18129/api/health',
          reuseExistingServer: false,
          timeout: 90_000,
        },
        {
          command: 'node ./node_modules/vite/bin/vite.js preview --port 15229 --host 127.0.0.1',
          cwd: '.',
          env: {
            VITE_API_URL: 'http://127.0.0.1:18129',
          },
          url: 'http://127.0.0.1:15229',
          reuseExistingServer: false,
          timeout: 90_000,
        },
      ],
});
