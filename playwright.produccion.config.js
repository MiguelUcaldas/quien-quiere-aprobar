import { defineConfig } from '@playwright/test'

// Verificación contra la página PUBLICADA (no levanta servidor local).
// Uso: $env:URL_PUBLICA='https://.../quien-quiere-aprobar/'; $env:CLAVE_ADMIN='...'; npx playwright test -c playwright.produccion.config.js
export default defineConfig({
  testDir: 'pruebas/produccion',
  timeout: 300000,
  expect: { timeout: 20000 },
  workers: 1,
  reporter: [['list']],
  use: { baseURL: process.env.URL_PUBLICA, acceptDownloads: true, locale: 'es-CO' },
})
