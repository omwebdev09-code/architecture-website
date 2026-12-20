import { defineConfig } from '@playwright/test';

const PORT = 4173;
const BASE = `http://localhost:${PORT}`;

// One worker only: the test machine has little free RAM and the sequence loads 145 frames per page.
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  timeout: 180_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: BASE,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium', headless: true },
    },
  ],
  webServer: {
    command: `python tests/serve.py ${PORT}`,
    url: BASE,
    reuseExistingServer: true,
    cwd: __dirname,
  },
});
