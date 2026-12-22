import { readFileSync } from 'node:fs'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

// The app version, from package.json, built into the UI for the footer.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

export default defineConfig({
  // original-fs is built into Electron, but the bundler doesn't know it.
  main: { build: { rollupOptions: { external: ['original-fs'] } } },
  preload: {},
  renderer: {
    plugins: [react()],
    define: { __APP_VERSION__: JSON.stringify(version) }
  }
})
