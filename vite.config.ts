import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// base './' lets the same build run from any folder: GitHub Pages project sites,
// Cloudflare Pages, Vercel, a USB stick served by `npx serve`, etc.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'TNPSC Master',
        short_name: 'TNPSC Master',
        description: 'Free offline TNPSC Group 1/2/4 study app built from Samacheer Kalvi textbooks.',
        theme_color: '#4c1d95',
        background_color: '#f7f5ff',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg}', 'data/catalog.json'],
        globIgnores: ['data/books/**'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/data/books/'),
            handler: 'CacheFirst',
            options: { cacheName: 'tnpsc-books', expiration: { maxEntries: 80 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.endsWith('/data/catalog.json'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'tnpsc-catalog' },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
  },
})
