// Turn a gallery photo into a placeable sticker. The photo is
// downscaled on a canvas, an optional background cutout runs through
// the @imgly/background-removal library (loaded on demand from
// jsDelivr, never on page load), and the finished image is imported
// through the question-room sticker-import action — the same store the
// 🎨 palette reads. No API keys.
//
// Reading the photo is the hard part: a canvas read needs a CORS-clean
// image, and neither photo host sends CORS headers on GET (B2's CORS
// rule allows only PUT; Google Photos download URLs do not serve
// CORS-clean bytes either). So the photo is read three ways, in order:
// a direct fetch, an <img> load, and finally the same-origin proxy
// /api/sticker-photo, which fetches the bytes server-side where CORS
// does not apply. The proxy only serves the photo hosts this site
// already uses, so it cannot fetch arbitrary URLs.
//
// The sticker-import server limit is a 350,000-character data URL, so the
// image is encoded small (longest side 512px first) and shrunk further
// until it fits.

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// The server rejects data URLs longer than this (see sticker-import in
// question-room-worker/index.js).
export const STICKER_DATA_URL_LIMIT = 350000;
// Longest side, in pixels, tried in order when encoding a sticker.
export const STICKER_SIZE_STEPS = [512, 384, 256, 192];
// The jsDelivr +esm build, not the plain dist file: dist/index.mjs has
// bare imports (onnxruntime-web) that a browser cannot resolve without an
// import map, while +esm rewrites them to absolute CDN URLs.
export const BACKGROUND_REMOVAL_URL = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm';

// ---------------------------------------------------------------------------
// Sizing helpers
// ---------------------------------------------------------------------------

// Fit width/height inside maxSide (longest side), keeping the aspect
// ratio. Never upscales a smaller image.
export function downscaleSize(width, height, maxSide) {
  const w = Math.max(1, Math.round(Number(width) || 0));
  const h = Math.max(1, Math.round(Number(height) || 0));
  const limit = Math.max(1, Math.round(Number(maxSide) || 0));
  const longest = Math.max(w, h);
  if (longest <= limit) return { width: w, height: h };
  const scale = limit / longest;
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

// The sticker-import server limit is on the whole data URL string.
export function dataUrlFits(dataUrl, limit = STICKER_DATA_URL_LIMIT) {
  return typeof dataUrl === 'string' && dataUrl.length <= limit;
}

// Longest side for an encode attempt, or null when the ladder is spent.
export function sizeStepForAttempt(attempt) {
  return STICKER_SIZE_STEPS[attempt] ?? null;
}

// ---------------------------------------------------------------------------
// Sticker naming
// ---------------------------------------------------------------------------

const ALBUM_LABELS = { General: 'Our memories', 'Old Photos': 'Older photos' };

function photoDateLabel(photo) {
  let date = null;
  if (photo?.uploadedAt && !Number.isNaN(Date.parse(photo.uploadedAt))) {
    date = new Date(photo.uploadedAt);
  } else {
    const stamp = Number(String(photo?.name || '').match(/^(\d{13})-/)?.[1]);
    if (stamp) date = new Date(stamp);
  }
  return date ? date.toLocaleDateString([], { dateStyle: 'medium' }) : '';
}

// A short name for the sticker library, e.g. "Our memories · 30 Nov 2026".
export function stickerNameFor(photo) {
  const album = ALBUM_LABELS[photo?.album] || String(photo?.album || '').trim();
  const parts = [album, photoDateLabel(photo)].filter(Boolean);
  return (parts.join(' · ') || 'Photo').slice(0, 40);
}

// Any cutout failure falls back to the whole photo — except a deliberate
// cancel, which must never silently become a sticker nobody asked for.
export function shouldFallbackToWholePhoto(error) {
  return !error || error.name !== 'AbortError';
}

// ---------------------------------------------------------------------------
// Asking the user how the sticker should look
// ---------------------------------------------------------------------------

// Ask how the sticker should look. dialog.js only gained choice() with
// photo stickers, so a stale cached copy has confirm() but no choice() —
// and a stale cache must never leave the button dead. Fall back to a
// confirm for the whole photo, and to the whole photo outright when no
// dialog loaded at all. Resolves with 'whole', 'cutout', or null
// (cancelled).
export async function askStickerStyle(dialog) {
  if (dialog && typeof dialog.choice === 'function') {
    return await dialog.choice('How should this sticker look?', {
      title: 'Make a sticker',
      eyebrow: 'From this photo',
      choices: [
        { value: 'whole', label: 'Whole photo' },
        { value: 'cutout', label: 'Cut out background' },
      ],
      cancelText: 'Not now',
    });
  }
  if (dialog && typeof dialog.confirm === 'function') {
    const sure = await dialog.confirm('Make the whole photo into a sticker?', {
      title: 'Make a sticker',
      confirmText: 'Make it',
      cancelText: 'Not now',
    });
    return sure ? 'whole' : null;
  }
  return 'whole';
}

// ---------------------------------------------------------------------------
// Canvas helpers
// ---------------------------------------------------------------------------

function drawToCanvas(source, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not draw that photo.');
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

function canvasToDataUrl(canvas, mime, quality) {
  const dataUrl = canvas.toDataURL(mime, quality);
  // Browsers that cannot encode the requested format silently return PNG.
  const actual = (dataUrl.match(/^data:(image\/[a-z0-9+]+);/) || [])[1] || '';
  return { dataUrl, mime: actual };
}

function loadImageElement(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = url;
  });
}

// Close a bitmap if it can be closed; an already-closed bitmap is fine.
function closeBitmap(bitmap) {
  try { bitmap?.close?.(); } catch { /* already closed */ }
}

// ---------------------------------------------------------------------------
// Reading the photo
// ---------------------------------------------------------------------------

// Fetch a photo through the same-origin proxy
// (functions/api/sticker-photo.js). The proxy fetches the bytes
// server-side, where CORS does not apply, and returns them with an
// image content-type. Throws when the proxy refuses or the download
// fails; the caller decides what the failure means for the user.
export async function fetchPhotoViaProxy(url, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl('/api/sticker-photo', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(
      result.error
      || `The photo proxy could not read that photo (HTTP ${response.status}).`,
    );
  }
  return await response.blob();
}

// Read the photo as a bitmap we can draw. Direct fetch first, then an
// <img> load, then the same-origin proxy as the last resort: the photo
// hosts send no CORS headers on GET, so the first two fail for every
// gallery photo while the proxy reads the bytes server-side.
// When the proxy fails too, its own error message is the real reason
// (not signed in, host not served, download failed) — surface it so the
// user sees why, instead of a generic "could not be read". The generic
// message is only the fallback when the proxy error carries no message.
// When the proxy succeeds but the bytes will not decode, the error
// names the download's size and type instead, so the failing stage
// (download vs decode) is visible to the user.
// fetchImpl and fetchViaProxy are injectable so tests can stub the
// network; production uses the global fetch and the real proxy.
export async function loadPhotoBitmap(
  photo,
  { fetchImpl = globalThis.fetch, fetchViaProxy = fetchPhotoViaProxy } = {},
) {
  const url = photo?.fullUrl || photo?.url;
  if (!url) throw new Error('That photo has no image to turn into a sticker yet.');
  try {
    const response = await fetchImpl(url, { mode: 'cors' });
    if (!response.ok) throw new Error(`Photo download failed (HTTP ${response.status}).`);
    const blob = await response.blob();
    return await createImageBitmap(blob);
  } catch {
    try {
      return await createImageBitmap(await loadImageElement(url));
    } catch {
      let blob;
      try {
        blob = await fetchViaProxy(url);
      } catch (proxyError) {
        const message = typeof proxyError?.message === 'string' && proxyError.message.trim()
          ? proxyError.message
          : '';
        throw new Error(
          message
          || 'That photo could not be read for a sticker. Try a photo saved from this device instead.',
        );
      }
      // The download and the decode are separate steps with separate
      // errors on purpose: if the proxy returns bytes the bitmap
      // decoder rejects, the message says what came back (size and
      // type) so the failure stage is visible instead of hiding behind
      // the generic "could not be read" message.
      try {
        return await createImageBitmap(blob);
      } catch (decodeError) {
        const size = blob?.size ?? 'unknown';
        const type = blob?.type || 'unknown type';
        const detail = typeof decodeError?.message === 'string' && decodeError.message.trim()
          ? ` (${decodeError.message.trim()})`
          : '';
        throw new Error(
          `That photo downloaded (${size} bytes, ${type}) but could not be turned into a sticker image${detail}.`,
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Cutout tool (background removal, loaded on demand)
// ---------------------------------------------------------------------------

// One shared default importer: warmCutoutTool and the cutout itself
// must pass the *same function* or the warmed module is never reused.
const defaultImportCutoutLibrary = url => import(url);

// The cutout tool, warmed in the background while the user is still
// choosing whole vs cut-out, so the ~40 MB model download overlaps the
// decision instead of starting after it. The library caches the model
// in the browser afterwards, so the next cutout skips the download
// entirely. Warming never throws and never breaks sticker making: a
// failed warm-up is forgotten and the real cutout loads the tool fresh.
let warmedCutout = null; // { importer, promise } | null

export function warmCutoutTool(importCutoutLibrary = defaultImportCutoutLibrary) {
  if (!warmedCutout || warmedCutout.importer !== importCutoutLibrary) {
    const promise = (async () => {
      const module = await importCutoutLibrary(BACKGROUND_REMOVAL_URL);
      // preload() downloads the model now; removeBackground() would
      // download it on first use instead. An older cached copy of the
      // library may not export preload — then the import alone still
      // saves the library download later.
      if (typeof module.preload === 'function') {
        await module.preload({ model: 'isnet_quint8' });
      }
      return module;
    })();
    warmedCutout = { importer: importCutoutLibrary, promise };
    promise.catch(() => {
      if (warmedCutout && warmedCutout.promise === promise) warmedCutout = null;
    });
  }
  return warmedCutout.promise;
}

// The warmed module when the warm-up got there first with the same
// importer; otherwise a fresh import. A failed warm-up falls through
// to the fresh import instead of failing the cutout.
async function loadCutoutModule(importCutoutLibrary) {
  if (warmedCutout && warmedCutout.importer === importCutoutLibrary) {
    try {
      const module = await warmedCutout.promise;
      if (module) return module;
    } catch {
      // Warm-up failed; load the tool fresh below.
    }
  }
  return importCutoutLibrary(BACKGROUND_REMOVAL_URL);
}

// Remove the background from a bitmap with the on-demand cutout library.
// The smallest model (~40 MB download, cached by the browser afterwards)
// is plenty for a sticker. Throws on any failure; the caller decides
// whether to fall back to the whole photo.
async function cutoutBitmap(bitmap, onStatus, importCutoutLibrary) {
  onStatus('Getting the cutout tool ready…');
  let removeBackground;
  try {
    const module = await loadCutoutModule(importCutoutLibrary);
    removeBackground = module.default || module.removeBackground;
    if (typeof removeBackground !== 'function') throw new Error('The cutout tool did not load correctly.');
  } catch (error) {
    throw new Error(`The cutout tool could not load. ${error?.message || ''}`.trim());
  }
  // The model resizes to 1024px internally and the sticker is at most
  // 512px anyway, so a bigger input only costs time.
  const size = downscaleSize(bitmap.width, bitmap.height, 512);
  const canvas = drawToCanvas(bitmap, size.width, size.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The cutout tool could not read that photo.');
  onStatus('Cutting out…');
  const cut = await removeBackground(blob, {
    model: 'isnet_quint8',
    output: { format: 'image/png' },
    progress: (key, current, total) => {
      if (typeof key === 'string' && key.startsWith('compute:')) {
        onStatus('Cutting out…');
        return;
      }
      if (total > 0) {
        onStatus(`Getting the cutout tool ready… ${Math.round((current / total) * 100)}%`);
      }
    },
  });
  return createImageBitmap(cut);
}

// ---------------------------------------------------------------------------
// Importing the finished sticker
// ---------------------------------------------------------------------------

async function importSticker({ user, name, dataUrl }) {
  const response = await fetch('/api/question-room', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'sticker-import', user, name, dataUrl }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || 'Could not save that sticker.');
    error.status = response.status;
    throw error;
  }
  return result.sticker;
}

// ---------------------------------------------------------------------------
// Making the sticker
// ---------------------------------------------------------------------------

// Make a sticker from a gallery photo and import it.
// mode: 'whole' for the full photo, 'cutout' to remove the background
// (falls back to the whole photo when the cutout fails).
// Returns { sticker, fellBack }.
export async function makePhotoSticker(photo, options = {}) {
  const {
    user,
    mode = 'whole',
    onStatus = () => {},
    importCutoutLibrary = defaultImportCutoutLibrary,
    postSticker = importSticker,
  } = options;
  if (!user || !['Chloe', 'Alex'].includes(user)) throw new Error('Sign in first, then make a sticker.');
  const name = stickerNameFor(photo);
  onStatus('Getting your photo ready…');
  const bitmap = await loadPhotoBitmap(photo);
  let source = bitmap;
  let transparent = false;
  let fellBack = false;
  try {
    if (mode === 'cutout') {
      try {
        source = await cutoutBitmap(bitmap, onStatus, importCutoutLibrary);
        transparent = true;
      } catch (error) {
        if (!shouldFallbackToWholePhoto(error)) throw error;
        fellBack = true;
        onStatus('The cutout did not work, so using the whole photo instead…');
        source = bitmap;
        transparent = false;
      }
    }
    onStatus('Saving your sticker…');
    let lastError = null;
    for (let attempt = 0; attempt < STICKER_SIZE_STEPS.length; attempt++) {
      const maxSide = STICKER_SIZE_STEPS[attempt];
      const size = downscaleSize(source.width, source.height, maxSide);
      const canvas = drawToCanvas(source, size.width, size.height);
      // WebP keeps the file small and preserves transparency for cutouts;
      // fall back to PNG/JPEG when the browser cannot encode WebP.
      let encoded = canvasToDataUrl(canvas, 'image/webp', transparent ? 0.92 : 0.85);
      if (encoded.mime !== 'image/webp') {
        encoded = canvasToDataUrl(
          canvas,
          transparent ? 'image/png' : 'image/jpeg',
          transparent ? undefined : 0.85,
        );
      }
      if (!dataUrlFits(encoded.dataUrl) && attempt < STICKER_SIZE_STEPS.length - 1) continue;
      try {
        const sticker = await postSticker({ user, name, dataUrl: encoded.dataUrl });
        return { sticker, fellBack };
      } catch (error) {
        lastError = error;
        // The server said too large: try the next smaller size.
        if (error?.status === 413 && attempt < STICKER_SIZE_STEPS.length - 1) continue;
        throw error;
      }
    }
    throw lastError || new Error('That sticker is too large to save.');
  } finally {
    closeBitmap(bitmap);
    if (source !== bitmap) closeBitmap(source);
  }
}
