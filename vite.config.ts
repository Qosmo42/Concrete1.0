/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'ELECTRICIAN PRO',
        short_name: 'ELEC PRO',
        description: 'Pontaj, materiale, scule și calculator tehnic pentru electricieni',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'any',
        start_url: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,wav}'],
        globIgnores: ['**/jspdf*', '**/html2canvas*', '**/purify*', '**/index.es-*', '**/universal-single-thread*', '**/*.wav'],
        // report libraries and the PDF font are downloaded on first use, then cached
        runtimeCaching: [{ urlPattern: /\/assets\/.*\.(js|ttf)$|\/sounds\/.*\.wav$/, handler: 'CacheFirst', options: { cacheName: 'lazy-assets', expiration: { maxEntries: 40 } } }],
      },
    }),
  ],
  test: { environment: 'node' },
})
