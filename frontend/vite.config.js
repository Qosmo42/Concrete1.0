import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    // Dev only: forward API calls to Flask so the browser stays same-origin (cookies, no CORS).
    proxy: { '/api': 'http://127.0.0.1:5000' },
  },
  build: {
    chunkSizeWarningLimit: 1200, // the three.js chunk is large but only lazy-loaded
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Higher priority wins. React must be its own group, otherwise it is hoisted
          // into the three.js chunk and every page would download 1 MB of 3D code.
          groups: [
            { name: 'vendor', test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|cookie|set-cookie-parser)[\\/]/, priority: 30 },
            { name: 'three', test: /node_modules[\\/](three|@react-three|three-stdlib|troika|maath|camera-controls|suspend-react|its-fine|zustand|react-reconciler|@monogrid|meshline|stats)/, priority: 20 },
            { name: 'pdfjs', test: /node_modules[\\/]pdfjs-dist[\\/]/, priority: 25 },   // v13: only the PDF reader loads it
            { name: 'markdown', test: /node_modules[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
})
