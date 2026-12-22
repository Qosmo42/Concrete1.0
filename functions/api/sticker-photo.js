// Same-origin proxy that reads a gallery photo server-side so the
// browser can turn it into a sticker.
//
// Why a proxy exists at all: drawing a photo on a canvas needs a
// CORS-clean image, and neither photo host sends CORS headers on GET —
// B2's CORS rule (b2-cors.json) allows only PUT, and Google Photos
// full-size download URLs do not serve CORS-clean bytes either. The
// tile <img> still displays because a plain image load does not need
// CORS, so the sticker flow's direct fetch and <img> fallback both
// fail while the photo itself looks fine. The browser therefore asks
// this endpoint, which fetches the bytes server-side (no CORS there)
// and returns them with an image content-type.
//
// Safety: the proxy only fetches https URLs whose host is one of the
// photo hosts this site already serves — Google Photos
// (*.googleusercontent.com), the configured B2 endpoint host, or the
// site's own origin. Anything else is rejected before any fetch, and
// a redirect that lands on another host is rejected too. The response
// must be an image under 20 MB. Every request needs the site's own
// sign-in and must come from the site itself, exactly like
// /api/google-auth. On previews there is no session secret, so the
// endpoint reports 401 and the browser keeps its direct-read path.

import { getGalleryUser, json, readJsonLimited, sameOrigin } from './_gallery-auth.js';

// Gallery uploads cap at 20 MB, so a sticker source never needs more.
export const MAX_STICKER_PHOTO_BYTES = 20 * 1024 * 1024;
export const ALLOWED_STICKER_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const MAX_BODY_BYTES = 2048;

// The photo hosts this site already serves. b2Host is the configured
// B2 endpoint host (the signed gallery URLs are built from it, see
// functions/api/gallery.js); siteHost is the site's own origin host.
// Google Photos serves every photo from a googleusercontent.com host.
export function isAllowedStickerPhotoHost(hostname, { b2Host = '', siteHost = '' } = {}) {
  const host = String(hostname || '').toLowerCase();
  if (!host) return false;
  if (b2Host && host === String(b2Host).toLowerCase()) return true;
  if (siteHost && host === String(siteHost).toLowerCase()) return true;
  if (host === 'googleusercontent.com' || host.endsWith('.googleusercontent.com')) return true;
  return false;
}

function b2HostFromEnv(env) {
  try { return new URL(env.B2_ENDPOINT).hostname || ''; } catch { return ''; }
}

function rejected(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Fetch a gallery photo's bytes through the allow-list. fetchImpl is
// injectable so tests can stub the photo host without touching the
// network; production uses the global fetch. Returns { bytes, contentType }.
export async function fetchStickerPhoto({ url, b2Host = '', siteHost = '', fetchImpl = globalThis.fetch }) {
  const hosts = { b2Host, siteHost };
  let parsed;
  try { parsed = new URL(String(url || '')); } catch { throw rejected('That photo address is not a valid photo link.', 400); }
  if (parsed.protocol !== 'https:') throw rejected('That photo address is not a valid photo link.', 400);
  if (!isAllowedStickerPhotoHost(parsed.hostname, hosts)) throw rejected('That photo comes from a place this site does not serve photos from.', 400);
  let response;
  try {
    response = await fetchImpl(parsed.href, { redirect: 'follow' });
  } catch {
    throw rejected('That photo could not be downloaded.', 502);
  }
  // A redirect must not smuggle in another host.
  try {
    const finalHost = new URL(response.url || parsed.href).hostname;
    if (!isAllowedStickerPhotoHost(finalHost, hosts)) throw rejected('That photo comes from a place this site does not serve photos from.', 400);
  } catch (error) {
    if (error?.status === 400) throw error;
    throw rejected('That photo could not be downloaded.', 502);
  }
  if (!response.ok) throw rejected('That photo could not be downloaded.', 502);
  const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_STICKER_IMAGE_TYPES.includes(contentType)) throw rejected('That photo did not come back as an image.', 400);
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_STICKER_PHOTO_BYTES) throw rejected('That photo is too large to turn into a sticker.', 413);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_STICKER_PHOTO_BYTES) throw rejected('That photo is too large to turn into a sticker.', 413);
  if (bytes.byteLength === 0) throw rejected('That photo came back empty.', 502);
  return { bytes, contentType };
}

export async function onRequestGet() {
  return json({ error: 'Use POST to fetch a gallery photo for a sticker.' }, 405);
}

export async function onRequestPost({ request, env }) {
  const user = await getGalleryUser(request, env);
  if (!user) return json({ error: 'Please sign in first.' }, 401);
  if (!sameOrigin(request)) return json({ error: 'This request must come from our website.' }, 403);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'Send a valid sticker-photo request.' }, 415);
  let body;
  try { body = await readJsonLimited(request, MAX_BODY_BYTES); }
  catch { return json({ error: 'Invalid sticker-photo request.' }, 400); }
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  if (!url || url.length > MAX_BODY_BYTES) return json({ error: 'Choose a photo from our gallery to turn into a sticker.' }, 400);
  let result;
  try {
    result = await fetchStickerPhoto({
      url,
      b2Host: b2HostFromEnv(env),
      siteHost: new URL(request.url).hostname,
    });
  } catch (error) {
    const status = [400, 413, 502].includes(error?.status) ? error.status : 502;
    // Return the specific reason: the fetch errors above are already
    // worded for the user ("could not be downloaded", "came back empty"),
    // and a generic message here would hide why the sticker failed.
    // The generic message is only the fallback when there is no message.
    const message = error?.message || 'That photo could not be read for a sticker.';
    return json({ error: message }, status);
  }
  return new Response(result.bytes, {
    status: 200,
    headers: { 'content-type': result.contentType, 'cache-control': 'no-store' },
  });
}
