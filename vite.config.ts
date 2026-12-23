import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { parseRentCastQuery, rentCastProxyResult } from './server/rentcast'

function rentCastProxy(apiKey: string | undefined): Plugin {
  const middleware = async (req: { method?: string; url?: string }, res: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body: string) => void }, next: () => void) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname !== '/api/listings') { next(); return }
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    if (req.method !== 'GET') { res.statusCode = 405; res.end(JSON.stringify({ source: 'error', listings: [], message: 'Method not allowed' })); return }
    const query = parseRentCastQuery(url.searchParams)
    if (!query) { res.statusCode = 400; res.end(JSON.stringify({ source: 'error', listings: [], message: 'Valid U.S. lat/lng coordinates are required' })); return }
    const result = await rentCastProxyResult(query, apiKey)
    res.statusCode = result.status
    res.end(JSON.stringify(result.body))
  }
  return {
    name: 'stoop-rentcast-proxy',
    configureServer(server) { server.middlewares.use(middleware) },
    configurePreviewServer(server) { server.middlewares.use(middleware) }
  }
}

export default defineConfig(({ mode }) => {
  // Empty prefix reads server-only variables for this config/middleware; they are never exposed via import.meta.env.
  const env = loadEnv(mode, process.cwd(), '')
  return {
    base: './',
    plugins: [react(), rentCastProxy(env.RENTCAST_API_KEY || process.env.RENTCAST_API_KEY)],
    build: {
      // MapLibre GL is intentionally a large client-side rendering engine; split vendor code for cacheability.
      chunkSizeWarningLimit: 1200,
      rollupOptions: { output: { manualChunks: { maplibre: ['maplibre-gl'], react: ['react', 'react-dom'], icons: ['lucide-react'] } } }
    }
  }
})
