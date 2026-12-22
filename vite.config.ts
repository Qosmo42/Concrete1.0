import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Content Security Policy для продакшен-сборки: только свои скрипты, локальный WASM и сеть по необходимости. */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' http: https:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'"
].join('; ');

function normalizeBase(value: string): string {
  const raw = (value || '/').trim();
  const withLead = raw.startsWith('/') ? raw : `/${raw}`;
  return withLead.endsWith('/') ? withLead : `${withLead}/`;
}

function cspPlugin(): Plugin {
  return {
    name: 'kartochki-csp',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
          injectTo: 'head-prepend'
        }
      ];
    }
  };
}

/** Подставляет базовый путь в 404.html для GitHub Pages (public копируется без обработки Vite). */
function pagesFallbackPlugin(base: string): Plugin {
  return {
    name: 'kartochki-pages-404',
    apply: 'build',
    closeBundle() {
      const file = path.resolve(process.cwd(), 'dist', '404.html');
      if (!fs.existsSync(file)) return;
      const html = fs.readFileSync(file, 'utf8');
      fs.writeFileSync(file, html.replaceAll('__BASE__', base));
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = normalizeBase(process.env.VITE_BASE ?? env.VITE_BASE ?? '/');

  return {
    base,
    plugins: [
      preact(),
      cspPlugin(),
      pagesFallbackPlugin(base),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        includeAssets: ['icons/*.png', 'icons/*.svg'],
        manifest: {
          name: 'Карточки',
          short_name: 'Карточки',
          description: 'Офлайн-кошелёк для дисконтных карт: штрих-коды и QR в одном месте',
          lang: 'ru',
          dir: 'ltr',
          start_url: base,
          scope: base,
          display: 'standalone',
          orientation: 'portrait',
          theme_color: '#f2f2f7',
          background_color: '#f2f2f7',
          categories: ['shopping', 'utilities'],
          icons: [
            { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
            { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
            {
              src: `${base}icons/icon-512-maskable.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable'
            }
          ],
          shortcuts: [
            { name: 'Открыть карту по умолчанию', short_name: 'Карта', url: `${base}#/fav` },
            { name: 'Добавить карту', short_name: 'Добавить', url: `${base}#/add` }
          ]
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,wasm,woff2}'],
          navigateFallback: `${base}index.html`,
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true
        },
        devOptions: { enabled: false }
      })
    ],
    server: { port: 5173, host: true },
    preview: { port: 4173, host: true }
  };
});
