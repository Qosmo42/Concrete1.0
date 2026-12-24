import { assetUrl } from './AssetUrl.js';
import { parseQualityTier } from './QualityTier.js';

export function versionedDataUrl(relPath) {
  const hashes = typeof window !== 'undefined' && window.__LZ_DATA_HASHES__ && typeof window.__LZ_DATA_HASHES__ === 'object'
    ? window.__LZ_DATA_HASHES__
    : null;
  const v = hashes && typeof hashes[relPath] === 'string' && hashes[relPath] ? hashes[relPath] : '';
  return assetUrl(v ? `${relPath}?v=${encodeURIComponent(v)}` : relPath);
}

export function detectPreBootQualityTier(urlParams) {
  const urlQ = parseQualityTier(urlParams?.get?.('quality'));
  if (urlQ) return urlQ;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'high';
  const ua = typeof navigator.userAgent === 'string' ? navigator.userAgent : '';
  const maxTouchPoints = Number.isFinite(navigator.maxTouchPoints) ? navigator.maxTouchPoints : 0;
  const innerW = Number.isFinite(window.innerWidth) ? window.innerWidth : 1280;
  const innerH = Number.isFinite(window.innerHeight) ? window.innerHeight : 720;
  const minSide = Math.min(innerW, innerH);
  const isIPad = /iPad/i.test(ua) || (maxTouchPoints > 1 && /Macintosh/i.test(ua));
  const isAndroidTablet = !isIPad && /Android/i.test(ua) && !/Mobile/i.test(ua) && minSide >= 600;
  if (isIPad || isAndroidTablet) return 'balanced';
  const isPhone =
    /MicroMessenger|iPhone|iPod|Mobile/i.test(ua) ||
    /Android/i.test(ua) ||
    minSide <= 520 ||
    (maxTouchPoints > 0 && innerW <= 900);
  if (isPhone) return 'mobile';
  const cores = Number.isFinite(navigator.hardwareConcurrency) ? navigator.hardwareConcurrency : 8;
  if (cores > 0 && cores <= 4) return 'balanced';
  return 'high';
}

const BOOT_PREFS_KEY = 'lz_boot_prefs_v1';
export function loadBootPrefs(urlParams) {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(BOOT_PREFS_KEY) || '{}') || {};
  } catch {}
  const urlQ = parseQualityTier(urlParams.get('quality'));
  const validTod = ['day', 'sunset', 'night'].includes(saved.timeOfDay) ? saved.timeOfDay : 'day';
  // Only return an explicit quality override if ?quality= or user-saved preference exists;
  // otherwise return null so PerformanceManager.detectQualityTier() handles mobile/low-core/PC properly.
  const validQ = urlQ || parseQualityTier(saved.quality);
  const validFov = Number.isFinite(Number(saved.fov))
    ? Math.max(50, Math.min(90, Math.round(Number(saved.fov))))
    : 62;
  return { timeOfDay: validTod, quality: validQ, fov: validFov };
}
export function saveBootPrefs(prefs) {
  try {
    localStorage.setItem(BOOT_PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}
