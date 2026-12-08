import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 2000,
    rolldownOptions: {
      output: {
        // Libraries apart from the app: they change rarely, so they stay cached between
        // releases, and the browser fetches the pieces in parallel.
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\/](three|@react-three)[\/]/, priority: 3 },
            { name: 'orbit', test: /node_modules[\/](satellite\.js|topojson-client|world-atlas)[\/]/, priority: 2 },
            { name: 'vendor', test: /node_modules[\/]/, priority: 1 },
          ],
        },
      },
    },
  },
  // satellite.js ships an optional wasm build whose worker uses top-level await.
  worker: { format: 'es' },
  // Polling: the native watcher on this drive sometimes misses rapid successive saves.
  server: {
    port: 5180,
    strictPort: true,
    watch: { usePolling: true, interval: 150 },
  },
})
