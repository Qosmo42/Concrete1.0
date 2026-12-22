// Google Photos sign-in that covers every device.
//
// The gallery used to sign in from the browser only (Google Identity
// Services implicit flow): the short-lived access token lived in one
// device's browser storage, so every device had to connect on its own.
// This endpoint stores the connection on the site's server instead, so
// signing in once signs in every device.
//
// How it works:
// - The browser asks Google for an authorization code (GIS code client,
//   popup, access_type 'offline', prompt 'consent'). The code goes to
//   POST /api/google-auth { action: 'exchange' }, and the server swaps
//   it with Google for a refresh token using the OAuth client secret,
//   which lives only in a Cloudflare Pages environment secret
//   (GOOGLE_OAUTH_CLIENT_SECRET) — never in this repo.
// - The refresh token is encrypted (AES-GCM, key derived from
//   GALLERY_SESSION_SECRET) and kept in one row of the google_auth
//   table in the couples-relationships-whiteboard D1 database, reusing the existing
//   WHITEBOARD_DB binding. It is never returned to the browser, never
//   logged, and never written to GitHub.
// - POST /api/google-auth { action: 'token' } mints a short-lived
//   access token from the stored refresh token. The browser saves that
//   token in its own storage exactly like before, so photo loading and
//   uploads do not change.
// - POST /api/google-auth { action: 'disconnect' } revokes the refresh
//   token at Google and deletes the stored row.
//
// Every action needs the site's own sign-in (the gallery session
// cookie), so a random visitor cannot mint tokens or read the stored
// connection. When the server is not set up — previews have no D1
// binding and no client secret — every action reports that plainly and
// the gallery keeps working on its browser-only sign-in, exactly as
// it does today.
//
// The code flow runs as a popup and hands the code straight to the
// browser, so there is no redirect back to the site: Google's token
// endpoint expects the literal redirect_uri 'postmessage' for codes
// from that flow, and no redirect URI needs registering in Google
// Cloud Console. The OAuth client itself is the same web client the
// gallery already uses; its client ID is read from the Question Room
// Durable Object, like /api/youtube-config does.

import { getGalleryUser, json, readJsonLimited, roomRequest, sameOrigin } from './_gallery-auth.js';

export const GOOGLE_PHOTOS_SCOPES = [
  'https://www.googleapis.com/auth/photoslibrary.appendonly',
  'https://www.googleapis.com/auth/photoslibrary.readonly.appcreateddata'
];
// The YouTube scopes the site asks for elsewhere, so videos can be
// uploaded to the shared channel. They are NOT part of the shared
// server connection: the server connection is Photos-only (see
// GOOGLE_SERVER_SCOPES below), because the OAuth consent screen lists
// only the Photos scopes and Google refuses a code that asks for more.
// Video uploads use their own browser token client instead
// (assets/js/gallery-videos.js), so nothing is lost.
export const GOOGLE_YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly'
];
// Everything a fresh server connection must be granted: the Photos
// scopes only. The consent screen lists exactly these, so the code
// client can request them and Google grants them. YouTube scopes are
// deliberately not here (see above).
export const GOOGLE_SERVER_SCOPES = [...GOOGLE_PHOTOS_SCOPES];
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
// See the header comment: the GIS code client uses a popup, so Google
// expects this literal value when the server swaps the code.
const GOOGLE_REDIRECT_URI = 'postmessage';
const MAX_BODY_BYTES = 2048;

function base64UrlEncode(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

// The encryption key is derived from the gallery session secret with a
// domain separator, so the same secret is never used raw for two jobs.
// A fresh random IV is used for every encryption, and the stored value
// carries its version so the format can change later.
async function deriveEncryptionKey(secret) {
  const material = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${secret}:google-auth-encryption:v1`)
  );
  return crypto.subtle.importKey('raw', material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptRefreshToken(secret, refreshToken) {
  const key = await deriveEncryptionKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(refreshToken)
  ));
  return `v1.${base64UrlEncode(iv)}.${base64UrlEncode(ciphertext)}`;
}

// Returns the refresh token, or null when the stored value is missing,
// malformed, or was not encrypted with this secret.
export async function decryptRefreshToken(secret, stored) {
  const parts = String(stored || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const key = await deriveEncryptionKey(secret);
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64UrlDecode(parts[1]) },
      key,
      base64UrlDecode(parts[2])
    );
    const token = new TextDecoder().decode(plaintext);
    return token || null;
  } catch {
    return null;
  }
}

// --- D1 store (one row, id = 1, in the shared couples-relationships-whiteboard
// database — the same binding the whiteboard uses, so no new binding
// is needed in wrangler.toml). ---

async function ensureGoogleAuthTable(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS google_auth (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      refresh_token TEXT NOT NULL DEFAULT '',
      scope TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    )`
  ).run();
}

export async function getStoredGoogleAuth(db) {
  let row;
  try {
    row = await db.prepare('SELECT refresh_token, scope, updated_at FROM google_auth WHERE id = 1').first();
  } catch (e) {
    // First use: the table does not exist yet.
    if (/no such table/i.test(e.message || '')) {
      await ensureGoogleAuthTable(db);
      row = await db.prepare('SELECT refresh_token, scope, updated_at FROM google_auth WHERE id = 1').first();
    } else {
      throw e;
    }
  }
  if (!row || !row.refresh_token) return null;
  return { refreshToken: row.refresh_token, scope: row.scope || '', updatedAt: row.updated_at || '' };
}

async function saveStoredGoogleAuth(db, { refreshToken, scope }) {
  await ensureGoogleAuthTable(db);
  const now = new Date().toISOString();
  const updated = await db.prepare(
    'UPDATE google_auth SET refresh_token = ?, scope = ?, updated_at = ? WHERE id = 1'
  ).bind(refreshToken, scope || '', now).run();
  const changed = updated && updated.meta ? updated.meta.changes : 0;
  if (!changed) {
    await db.prepare(
      'INSERT INTO google_auth (id, refresh_token, scope, updated_at) VALUES (1, ?, ?, ?)'
    ).bind(refreshToken, scope || '', now).run();
  }
}

async function deleteStoredGoogleAuth(db) {
  try {
    await db.prepare('DELETE FROM google_auth WHERE id = 1').run();
  } catch (e) {
    // Nothing was ever stored: the table does not exist yet.
    if (!/no such table/i.test(e.message || '')) throw e;
  }
}

// --- Google token endpoint calls. fetchImpl is injectable so tests can
// stub Google without touching the network; production uses the global
// fetch. Tokens are never logged here. ---

function googleError(error, fallback) {
  const err = new Error(String(error?.error_description || error?.error || fallback));
  err.googleError = String(error?.error || '');
  return err;
}

export async function exchangeAuthCode({ code, clientId, clientSecret, fetchImpl = globalThis.fetch }) {
  const response = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: GOOGLE_REDIRECT_URI,
      grant_type: 'authorization_code'
    })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw googleError(result, 'Google could not exchange the sign-in code.');
  return result;
}

export async function refreshAccessToken({ refreshToken, clientId, clientSecret, fetchImpl = globalThis.fetch }) {
  const response = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token'
    })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw googleError(result, 'Google could not refresh our connection.');
  return result;
}

export async function revokeGoogleToken({ token, fetchImpl = globalThis.fetch }) {
  try {
    await fetchImpl(GOOGLE_REVOKE_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token })
    });
  } catch {
    // Revocation is best effort: the stored row is deleted either way.
  }
}

// The OAuth web client ID lives in the Question Room Durable Object,
// set from /api/youtube-config, or in the Worker's
// GOOGLE_OAUTH_CLIENT_ID secret — the same place the browser reads it
// from, so there is no second copy of it to keep in sync. There is no
// hardcoded fallback client ID.
async function getGoogleClientId(env) {
  const response = await roomRequest(env, { action: 'get-youtube-client-id' });
  if (!response.ok) return '';
  const result = await response.json().catch(() => ({}));
  return typeof result.clientId === 'string' ? result.clientId : '';
}

// Server-side sign-in needs the D1 binding, the client secret, the
// session secret (which also encrypts the refresh token), and the
// Question Room binding (which holds the client ID). Previews have
// none of these, so they report as not configured and the gallery
// falls back to its browser-only sign-in.
export function serverAuthConfigured(env) {
  return Boolean(
    env.WHITEBOARD_DB &&
    env.GOOGLE_OAUTH_CLIENT_SECRET &&
    env.GALLERY_SESSION_SECRET &&
    env.QUESTION_ROOM &&
    env.GALLERY_INTERNAL_SECRET
  );
}

function isValidAuthCode(code) {
  return typeof code === 'string' && code.length >= 1 && code.length <= 500 && /^[A-Za-z0-9\-_/]+$/.test(code);
}

function scopesCoverGranted(grantedScope) {
  const granted = String(grantedScope || '').split(' ').filter(Boolean);
  return GOOGLE_SERVER_SCOPES.every(scope => granted.includes(scope));
}

// Whether a granted scope string covers the YouTube upload scopes.
// The server connection is Photos-only, so a fresh connection reports
// false here; the flag only ever reads true for an older stored
// connection that was granted the YouTube scopes as well. Video
// uploads do not depend on it — they use their own browser token
// client (assets/js/gallery-videos.js).
function hasYoutubeUploadScope(grantedScope) {
  const granted = String(grantedScope || '').split(' ').filter(Boolean);
  return GOOGLE_YOUTUBE_SCOPES.every(scope => granted.includes(scope));
}

export async function onRequestGet({ request, env }) {
  const user = await getGalleryUser(request, env);
  if (!user) return json({ error: 'Please sign in first.' }, 401);
  if (!serverAuthConfigured(env)) return json({ ok: true, serverConfigured: false, connected: false, youtubeUpload: false });
  let stored;
  try {
    stored = await getStoredGoogleAuth(env.WHITEBOARD_DB);
  } catch {
    return json({ error: 'Google Photos sign-in status is unavailable right now.' }, 503);
  }
  return json({ ok: true, serverConfigured: true, connected: Boolean(stored), youtubeUpload: hasYoutubeUploadScope(stored?.scope) });
}

export async function onRequestPost({ request, env }) {
  const user = await getGalleryUser(request, env);
  if (!user) return json({ error: 'Please sign in first.' }, 401);
  if (!sameOrigin(request)) return json({ error: 'This request must come from our website.' }, 403);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'Send a valid Google Photos request.' }, 415);
  let body;
  try {
    body = await readJsonLimited(request, MAX_BODY_BYTES);
  } catch {
    return json({ error: 'Invalid Google Photos request.' }, 400);
  }

  if (body.action === 'exchange') {
    if (!isValidAuthCode(body.code)) return json({ error: 'That Google sign-in did not finish properly. Try connecting again.' }, 400);
    if (!serverAuthConfigured(env)) return json({ error: 'Google Photos sign-in on this site is not set up yet. The site owner needs to add the Google client secret first.' }, 503);
    const clientId = await getGoogleClientId(env).catch(() => '');
    if (!clientId) return json({ error: 'Google Photos sign-in is not configured yet.' }, 503);
    let result;
    try {
      result = await exchangeAuthCode({ code: body.code, clientId, clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET });
    } catch (error) {
      if (error.googleError === 'invalid_grant') return json({ error: 'That Google sign-in expired before it finished. Try connecting again.' }, 400);
      return json({ error: `Google could not finish the sign-in. ${String(error.message || '').slice(0, 200)}` }, 502);
    }
    if (!scopesCoverGranted(result.scope)) {
      return json({ error: 'Google signed in, but it did not grant photo access. In Google Cloud add photoslibrary.appendonly and photoslibrary.readonly.appcreateddata to the OAuth consent screen, then connect again.' }, 400);
    }
    const existing = await getStoredGoogleAuth(env.WHITEBOARD_DB).catch(() => null);
    if (typeof result.refresh_token === 'string' && result.refresh_token) {
      const encrypted = await encryptRefreshToken(env.GALLERY_SESSION_SECRET, result.refresh_token);
      await saveStoredGoogleAuth(env.WHITEBOARD_DB, { refreshToken: encrypted, scope: result.scope || '' });
    } else if (!existing) {
      // Google only hands out a refresh token on a fresh consent. With
      // none stored and none issued, there is nothing lasting to keep.
      return json({ error: 'Google signed in but did not give this site a lasting connection. Remove the site’s access in Google Account security settings, then connect again.' }, 400);
    }
    return json({ ok: true, connected: true });
  }

  if (body.action === 'token') {
    if (!serverAuthConfigured(env)) return json({ error: 'Google Photos sign-in on this site is not set up yet.', connected: false }, 503);
    const stored = await getStoredGoogleAuth(env.WHITEBOARD_DB).catch(() => null);
    if (!stored) return json({ error: 'Google Photos is not connected yet. Connect our shared Google Photos account first.', connected: false }, 409);
    const refreshToken = await decryptRefreshToken(env.GALLERY_SESSION_SECRET, stored.refreshToken);
    if (!refreshToken) {
      await deleteStoredGoogleAuth(env.WHITEBOARD_DB).catch(() => {});
      return json({ error: 'Our saved Google Photos connection could not be read. Connect our shared Google Photos account again.', connected: false }, 409);
    }
    const clientId = await getGoogleClientId(env).catch(() => '');
    if (!clientId) return json({ error: 'Google Photos sign-in is not configured yet.', connected: false }, 503);
    let result;
    try {
      result = await refreshAccessToken({ refreshToken, clientId, clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET });
    } catch (error) {
      if (error.googleError === 'invalid_grant') {
        // The refresh token was revoked or expired: forget it so the
        // gallery asks to connect again instead of failing forever.
        await deleteStoredGoogleAuth(env.WHITEBOARD_DB).catch(() => {});
        return json({ error: 'Google Photos needs reconnecting — our saved connection was revoked or expired. Connect our shared Google Photos account again.', connected: false }, 401);
      }
      return json({ error: 'Google Photos could not refresh our connection right now. Please try again in a moment.', connected: true }, 502);
    }
    if (!result.access_token) return json({ error: 'Google Photos did not return a usable connection. Please try again.', connected: true }, 502);
    return json({ ok: true, access_token: result.access_token, expires_in: Number(result.expires_in) || 3600, scope: result.scope || stored.scope || '' });
  }

  if (body.action === 'disconnect') {
    if (!serverAuthConfigured(env)) return json({ ok: true, connected: false });
    const stored = await getStoredGoogleAuth(env.WHITEBOARD_DB).catch(() => null);
    if (stored) {
      const refreshToken = await decryptRefreshToken(env.GALLERY_SESSION_SECRET, stored.refreshToken);
      if (refreshToken) await revokeGoogleToken({ token: refreshToken });
      await deleteStoredGoogleAuth(env.WHITEBOARD_DB).catch(() => {});
    }
    return json({ ok: true, connected: false });
  }

  return json({ error: 'Unknown Google Photos action.' }, 400);
}
