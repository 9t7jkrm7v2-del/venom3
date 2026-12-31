// Web part of the iPhone app (Capacitor). Same source as the website, without the service worker: the files ship inside the app.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { 'virtual:pwa-register/react': path.resolve(import.meta.dirname, 'src/components/pwaStub.ts') } },
  build: { outDir: 'dist-ios', emptyOutDir: true },
})
