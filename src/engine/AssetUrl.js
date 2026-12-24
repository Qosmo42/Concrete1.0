/**
 * AssetUrl.js
 * Central URL resolver for static assets in /public/.
 * - Heavy media (/public/video/*, /public/audio/*) can be routed through
 *   window.__LZ_MEDIA_BASE__ (e.g. an optional CDN like `https://cdn.example.com`)
 *   so large media files are edge-cached at zero egress cost without consuming
 *   origin server peak bandwidth.
 * - Other /public/* assets (map JSON, textures) use window.__LZ_ASSET_BASE__ if set,
 *   otherwise load directly from same-origin HK Caddy (Brotli precompressed).
 */

const MEDIA_PREFIX_RE = /^\/?public\/(?:video|audio)\//i;

export function getAssetBase() {
  return (typeof globalThis !== 'undefined' && typeof globalThis.__LZ_ASSET_BASE__ === 'string')
    ? globalThis.__LZ_ASSET_BASE__.trim().replace(/\/+$/, '')
    : '';
}

export function getMediaBase() {
  return (typeof globalThis !== 'undefined' && typeof globalThis.__LZ_MEDIA_BASE__ === 'string')
    ? globalThis.__LZ_MEDIA_BASE__.trim().replace(/\/+$/, '')
    : '';
}

export function originAssetUrl(relPath) {
  if (typeof relPath !== 'string' || !relPath) return relPath;
  if (relPath.startsWith('/public/')) return relPath;
  if (relPath.startsWith('public/')) return `/${relPath}`;
  return relPath;
}

export function assetUrl(relPath) {
  if (typeof relPath !== 'string' || !relPath) return relPath;
  if (MEDIA_PREFIX_RE.test(relPath)) {
    const mediaBase = getMediaBase();
    if (mediaBase) {
      return `${mediaBase}/${relPath.replace(/^\/+/, '')}`;
    }
  }
  const base = getAssetBase();
  if (!base) return relPath;
  if (relPath.startsWith('/public/') || relPath.startsWith('public/')) {
    return `${base}/${relPath.replace(/^\/+/, '')}`;
  }
  return relPath;
}
