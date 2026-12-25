import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // Relative, because GitHub Pages serves the app under /pdfunlocker/.
  base: './',
  plugins: [react(), tailwindcss()],
  // mupdf uses top-level await and loads its wasm file relative to its own file.
  build: { target: 'esnext' },
  optimizeDeps: { exclude: ['mupdf'] },
  worker: { format: 'es' },
})
