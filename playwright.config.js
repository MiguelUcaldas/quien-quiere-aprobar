import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'pruebas/e2e',
  timeout: 240000,
  expect: { timeout: 12000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173/quien-quiere-aprobar/',
    acceptDownloads: true,
    locale: 'es-CO',
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173/quien-quiere-aprobar/',
    reuseExistingServer: true,
    timeout: 60000,
  },
})
