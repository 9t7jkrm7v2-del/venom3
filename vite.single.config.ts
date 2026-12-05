// Single-file build: one HTML you can double-click on the Mac (no server, no internet).
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import path from 'node:path'
import fs from 'node:fs'

const PRIVATE_BG = process.env.VENOM_PRIVATE_BG ?? path.resolve(__dirname, '../venom3-private/defaultBg.ts')

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: {
    alias: {
      'virtual:pwa-register/react': path.resolve(__dirname, 'src/components/pwaStub.ts'),
      // Private local build only: personal background photo lives OUTSIDE the repo.
      ...(fs.existsSync(PRIVATE_BG) ? { '../assets/defaultBg': PRIVATE_BG, '../../assets/defaultBg': PRIVATE_BG } : {}),
    },
  },
  build: { outDir: 'dist-single', assetsInlineLimit: 100000000 },
})
