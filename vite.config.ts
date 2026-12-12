import { defineConfig, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Unknown addresses get public/404.html with a 404 status, as on the live host (wrangler.jsonc),
 * instead of Vite's single-page fallback to the app. The app has no routes of its own, so any
 * page request other than the root is unknown; files (with an extension) are left to Vite.
 */
function notFoundPage(): Plugin {
  // the project has no @types/node: the few request fields used here
  type Req = { url?: string; headers: Record<string, string | string[] | undefined> }
  const serve404: Connect.NextHandleFunction = (incoming, res, next) => {
    const req = incoming as unknown as Req
    const path = (req.url ?? '/').split('?')[0]
    const isPage = String(req.headers.accept ?? '').includes('text/html') && !path.startsWith('/@')
    if (!isPage || path === '/' || /\.[a-z0-9]+$/i.test(path.split('/').pop() ?? '')) return next()
    req.url = '/404.html'
    // no 304 for a cached copy, and the static handler's 200 becomes the 404 this is
    delete req.headers['if-none-match']
    delete req.headers['if-modified-since']
    const writeHead = res.writeHead
    res.writeHead = function (this: typeof res, ...args: Parameters<typeof writeHead>) {
      args[0] = 404
      return writeHead.apply(this, args)
    } as typeof writeHead
    next()
  }
  return {
    name: 'axion:not-found-page',
    configureServer: (server) => void server.middlewares.use(serve404),
    configurePreviewServer: (server) => void server.middlewares.use(serve404),
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), notFoundPage()],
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
