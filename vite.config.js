import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Cambia el nombre si tu repositorio de GitHub se llama distinto.
export default defineConfig({
  base: '/quien-quiere-aprobar/',
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  test: {
    include: ['pruebas/**/*.test.js'],
    testTimeout: 120000,
    hookTimeout: 120000,
    fileParallelism: false,
  },
})
