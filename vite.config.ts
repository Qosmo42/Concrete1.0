import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function normalizeSiteUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return trimmed;
  } catch {
    return '';
  }
}

export default defineConfig(({command}) => {
  const basePath = (process.env.VITE_BASE_PATH || '/').trim() || '/';
  const isRelativeBase = basePath === './' || basePath.startsWith('./');
  const siteUrl = normalizeSiteUrl(
    process.env.VITE_SITE_URL || (isRelativeBase ? '' : process.env.APP_URL || '')
  );
  const isProdBuild = command === 'build';
  const rootDir = import.meta.dirname;
  const canonicalTarget = siteUrl ? `${siteUrl}/` : isRelativeBase ? './' : basePath.endsWith('/') ? basePath : `${basePath}/`;

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Shield <link rel="canonical" href="/"> from Vite 8's HTML asset file reader
      // (which throws EISDIR when trying to read directory "/"), then emit the exact
      // resolved canonical, og:url, og:image, twitter:image, and icon/manifest URLs.
      {
        name: 'guard-canonical-before-html-build',
        transformIndexHtml: {
          order: 'pre',
          handler(html: string): string {
            return html.replace(
              /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
              '<!--__APEX_CANONICAL__-->'
            );
          },
        },
      },
      {
        name: 'resolve-publish-urls',
        buildStart(): void {
          if (isProdBuild && !isRelativeBase && !siteUrl) {
            console.warn(
              '[APEX DROP 3D] Notice: VITE_SITE_URL is not set. Static og:url, og:image, twitter:image, and canonical tags will remain root-relative ("/"). Set VITE_SITE_URL for full absolute URLs before deploying.'
            );
          }
        },
        transformIndexHtml: {
          order: 'post',
          handler(html: string): string {
            let out = html.replace(
              '<!--__APEX_CANONICAL__-->',
              `<link rel="canonical" href="${canonicalTarget}" />`
            );

            if (siteUrl) {
              out = out
                .replace(
                  /(<meta\s+property="og:url"\s+content=")\.?\/(")/g,
                  `$1${siteUrl}/"`
                )
                .replace(
                  /(<meta\s+(?:property="og:image"|name="twitter:image")\s+content=")\.?\/([^"]+")/g,
                  `$1${siteUrl}/$2`
                );
            } else if (isRelativeBase) {
              out = out
                .replace(/(<meta\s+property="og:url"\s+content=")\/(")/g, '$1./"')
                .replace(
                  /(<link\s+rel="(?:icon|apple-touch-icon|manifest)"[^>]*\bhref=")\/([^"]+")/g,
                  '$1./$2'
                )
                .replace(
                  /(<meta\s+(?:property="og:image"|name="twitter:image")\s+content=")\/([^"]+")/g,
                  '$1./$2'
                );
            } else if (basePath !== '/' && basePath.startsWith('/')) {
              const prefix = basePath.replace(/\/+$/, '');
              out = out
                .replace(/(<meta\s+property="og:url"\s+content=")\/(")/g, `$1${prefix}/"`)
                .replace(
                  /(<link\s+rel="(?:icon|apple-touch-icon|manifest)"[^>]*\bhref=")\/([^"]+")/g,
                  `$1${prefix}/$2`
                )
                .replace(
                  /(<meta\s+(?:property="og:image"|name="twitter:image")\s+content=")\/([^"]+")/g,
                  `$1${prefix}/$2`
                );
            }

            return out;
          },
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
