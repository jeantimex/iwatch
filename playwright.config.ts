import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5193'

export default defineConfig({
  testDir: './tests',
  workers: 1,
  updateSnapshots: 'none',
  snapshotPathTemplate: '{testDir}/screenshots/{arg}{ext}',
  use: {
    baseURL,
    browserName: 'chromium',
    viewport: { width: 1802, height: 1000 },
    deviceScaleFactor: 1,
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5193 --strictPort',
    url: baseURL + '/comparison/',
  },
})
