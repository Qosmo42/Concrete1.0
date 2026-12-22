// Google Photos access-token storage for the gallery.
//
// The gallery talks to Google Photos straight from the browser with
// Google Identity Services (implicit flow), so there is no refresh token:
// a fresh access token lasts about an hour. To stop the gallery asking
// Alex and Chloe to sign in again on every visit, the short-lived
// access token is kept in this device's browser storage (localStorage)
// and reused while it is still valid. When it expires, the gallery tries
// a silent re-auth with Google first (prompt: 'none') and only asks the
// user to connect again if that fails.
//
// The token is never sent to our own server, never written to GitHub or
// to the site's database — it lives only in the browser. It is cleared
// automatically when it expires, when Google rejects it (401), and when
// the connection is reset.
//
// Pure helpers, exported so tests can check them without a DOM. `storage`
// is localStorage in the gallery and a fake in tests.

export const GOOGLE_PHOTOS_TOKEN_KEY = 'charlotte-google-photos-token';
// Tokens are treated as unusable this far before their real expiry, so a
// token never dies halfway through loading photos or an upload.
export const GOOGLE_PHOTOS_TOKEN_SKEW_MS = 60_000;

// --- Scopes ---------------------------------------------------------------

export function googlePhotosTokenHasScopes(grantedScope, requiredScopes) {
  const granted = String(grantedScope || '').split(' ').filter(Boolean);
  return requiredScopes.every(scope => granted.includes(scope));
}

// --- Saving ---------------------------------------------------------------

export function saveGooglePhotosToken(storage, { accessToken, expiresIn, scope }) {
  try {
    if (!accessToken || !Number.isFinite(Number(expiresIn)) || Number(expiresIn) <= 0) return false;
    storage.setItem(GOOGLE_PHOTOS_TOKEN_KEY, JSON.stringify({
      token: accessToken,
      expiresAt: Date.now() + Number(expiresIn) * 1000,
      scope: scope || '',
    }));
    return true;
  } catch {
    return false;
  }
}

// --- Reading --------------------------------------------------------------

// Returns { token, expiresAt, scope } when a usable token is stored, or
// null when there is none, it is expired (or about to expire), or it does
// not cover every required scope.
export function readGooglePhotosToken(storage, requiredScopes, now = Date.now()) {
  let raw;
  try {
    raw = storage.getItem(GOOGLE_PHOTOS_TOKEN_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let saved;
  try {
    saved = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!saved || typeof saved.token !== 'string' || !saved.token) return null;
  if (!Number.isFinite(saved.expiresAt) || saved.expiresAt - GOOGLE_PHOTOS_TOKEN_SKEW_MS <= now) return null;
  if (!googlePhotosTokenHasScopes(saved.scope, requiredScopes)) return null;
  return { token: saved.token, expiresAt: saved.expiresAt, scope: saved.scope || '' };
}

// --- Clearing -------------------------------------------------------------

export function clearGooglePhotosToken(storage) {
  try {
    storage.removeItem(GOOGLE_PHOTOS_TOKEN_KEY);
    return true;
  } catch {
    return false;
  }
}
