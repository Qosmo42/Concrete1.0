// Shared Google Photos helper for pages that show our gallery photos.
//
// Google Photos baseUrls expire, so a photo's display URL can never be
// stored — it has to be resolved fresh on every page load. The token
// comes from the site's shared server-side Google connection: the server
// mints a short-lived access token from the stored refresh token
// (POST /api/google-auth { action: 'token' }), so no page needs its own
// Google sign-in popup. When the server is not configured (previews) or
// the shared account is not connected, resolution quietly leaves the
// photos unresolved instead of failing the page.
(() => {
  // --- Access token -------------------------------------------------------
  // Minted once from the server and cached until shortly before expiry.
  let accessToken = '';
  let tokenExpiresAt = 0;
  let mintPromise = null;

  // Mint a fresh short-lived access token from the server's stored
  // connection. Concurrent callers share one in-flight mint.
  async function mintAccessToken() {
    if (mintPromise) return mintPromise;
    mintPromise = (async () => {
      const response = await fetch('/api/google-auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'token' })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.access_token) {
        throw new Error(result.error || 'Google Photos could not refresh our shared connection.');
      }
      accessToken = result.access_token;
      tokenExpiresAt = Date.now() + (Number(result.expires_in) || 3600) * 1000;
      return accessToken;
    })();
    try { return await mintPromise; }
    finally { mintPromise = null; }
  }

  async function getAccessToken(prompt = '', options = {}) {
    if (!options.force && accessToken && Date.now() < tokenExpiresAt - 60_000) return accessToken;
    return mintAccessToken();
  }

  function isConnected() {
    return Boolean(accessToken) && Date.now() < tokenExpiresAt - 60_000;
  }

  // Forget the token. Callers clear any resolved photo URLs themselves.
  function reset() {
    accessToken = '';
    tokenExpiresAt = 0;
  }

  // --- URL resolution -----------------------------------------------------
  // Resolve fresh display URLs for Google Photos entries (baseUrls expire,
  // so this runs on every page load). B2 entries already carry signed URLs
  // from /api/gallery and are left alone. Returns how many Google photos
  // were resolved. With allowPrompt false and no token to mint, it
  // resolves nothing and returns 0 instead of failing.
  async function resolvePhotoUrls(photos, allowPrompt = false) {
    const googlePhotos = (photos || []).filter(photo => photo.provider === 'google-photos');
    const uniquePhotos = [...new Map(googlePhotos.map(photo => [photo.mediaItemId, photo])).values()];
    if (!uniquePhotos.length) return 0;
    if (!allowPrompt && !isConnected()) {
      try { await getAccessToken(); }
      catch { return 0; }
    }
    const token = await getAccessToken(allowPrompt ? 'consent' : '');
    const byMediaId = new Map();
    googlePhotos.forEach(photo => {
      if (!byMediaId.has(photo.mediaItemId)) byMediaId.set(photo.mediaItemId, []);
      byMediaId.get(photo.mediaItemId).push(photo);
    });
    for (let start = 0; start < uniquePhotos.length; start += 50) {
      const batch = uniquePhotos.slice(start, start + 50);
      const query = new URLSearchParams();
      batch.forEach(photo => query.append('mediaItemIds', photo.mediaItemId));
      const response = await fetch(
        `https://photoslibrary.googleapis.com/v1/mediaItems:batchGet?${query}`,
        { headers: { authorization: `Bearer ${token}` } }
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401) reset();
        throw new Error(
          result.error?.message || 'Google Photos could not load our saved photos. Connect the shared account again.'
        );
      }
      for (const entry of result.mediaItemResults || []) {
        const media = entry.mediaItem;
        const photo = batch.find(item => item.mediaItemId === media?.id);
        if (!photo || !media?.baseUrl) continue;
        byMediaId.get(media.id)?.forEach(copy => {
          copy.url = `${media.baseUrl}=w400-h400`;
          copy.fullUrl = `${media.baseUrl}=d`;
        });
      }
    }
    return uniquePhotos.length;
  }

  window.GooglePhotos = {
    getAccessToken,
    isConnected,
    reset,
    resolvePhotoUrls
  };
})();
