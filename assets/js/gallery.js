// Gallery page: photo and video library, Google Photos sign-in, uploads,
// albums, lightbox, and turning photos into stickers.
//
// Single light theme; no theme presets, no reaction line.

import {
  saveGooglePhotosToken,
  readGooglePhotosToken,
  clearGooglePhotosToken,
} from './google-photos-token.js?v=1';
import { askStickerStyle, makePhotoSticker, warmCutoutTool } from './photo-stickers.js?v=4';
import {
  fetchLibraryLists,
  markPhotosWithoutUrlsGone,
  splitVisibleFirst,
  resolveGooglePhotoUrls,
  buildUploadedPhotoEntries,
} from './gallery-load.js?v=6';


// ---------------------------------------------------------------------------
// Page elements and library state
// ---------------------------------------------------------------------------

const form = document.getElementById('uploadForm');
const input = document.getElementById('photoInput');
const filename = document.getElementById('selectedFileName');
const uploadButton = document.getElementById('uploadBtn');
const status = document.getElementById('uploadStatus');
const folderCheckboxes = document.getElementById('folderCheckboxes');
const folderInput = document.getElementById('newFolderInput');
const createFolder = document.getElementById('createFolderBtn');
const folderView = document.getElementById('folderView');
const albumFilters = document.getElementById('albumFilters');
const search = document.getElementById('photoSearch');
const uploadCard = document.getElementById('uploadCard');

let user = '';
let folders = [];
let photos = [];
let videos = [];
let visiblePhotos = [];
let visibleItems = [];
let activeAlbum = 'all';
let viewMode = 'all';
let currentIndex = 0;
let signedAt = 0;
let refreshPromise = null;

// Google Photos token state (browser token client).
let googleAccessToken = '';
let googleTokenExpiresAt = 0;
let googleGrantedScopes = '';
let googleTokenClient = null;
let googleClientIdPromise = null;
let googlePendingRequest = null;

// Server-side Google Photos connection state.
let googleServerConfigured = false;
let googleServerConnected = false;
let googleServerStatusPromise = null;
let googleServerMintPromise = null;
let googleCodeClient = null;

const googlePhotosScopes = 'https://www.googleapis.com/auth/photoslibrary.appendonly https://www.googleapis.com/auth/photoslibrary.readonly.appcreateddata';

// The scopes the shared server connection asks for when the account
// is connected on the site: the Photos scopes only. They must match
// what the OAuth consent screen lists, or Google refuses the connect
// with invalid_scope. Video uploads are not part of this connection —
// they use their own browser token client (gallery-videos.js). The
// browser fallback token client below is Photos-only too, so existing
// browser-only Photos tokens keep working.
const googleServerScopes = googlePhotosScopes;

// The Google account that holds our shared photos. Silent re-auth (prompt:
// 'none') targets this account specifically, so it never silently signs
// in as a personal account and shows the wrong photos.
const googleSharedAccount = ''; // Alex & Chloe: put your shared Google account email here, or leave blank to choose at connect time.
const googleConnectButton = document.getElementById('googlePhotosConnect');
const googleStatus = document.getElementById('googlePhotosStatus');


// ---------------------------------------------------------------------------
// Google Photos status line
// ---------------------------------------------------------------------------

function setGoogleStatus(message, tone = 'info') {
  if (!googleStatus) return;
  googleStatus.textContent = message || '';
  googleStatus.dataset.tone = tone;
}

function googleAuthMessage(code, detail) {
  switch (code) {
    case 'popup_closed':
      return 'Google sign-in was closed before it finished. Try Connect our shared Google Photos again.';
    case 'popup_failed_to_open':
      return 'This browser blocked Google’s sign-in window. Allow pop-ups for this site, then try again.';
    case 'access_denied':
      return 'Google did not allow access. Add the shared account as a test user on the OAuth consent screen, or submit the app for verification, then try again.';
    case 'invalid_scope':
      return 'The Google app is not allowed to use the Photos scopes yet. Add photoslibrary.appendonly and photoslibrary.readonly.appcreateddata to the OAuth consent screen, then try again.';
    case 'origin_mismatch':
      return 'This website is not an authorised JavaScript origin for the Google OAuth client. Add it in Google Cloud Console, then try again.';
    case 'idpiframe_initialization_failed':
      return 'Google sign-in could not start in this browser. Third-party cookies may be blocked for this site.';
    case 'interaction_required':
      return 'Google needs you to sign in again before it can connect our shared account.';
    default:
      return `Google sign-in did not finish${code ? ` (${code})` : ''}.${detail ? ` ${detail}` : ''}`;
  }
}


// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const escapeHtml = value => {
  const el = document.createElement('span');
  el.textContent = value || '';
  return el.innerHTML;
};

const albumName = name => (
  name === 'Old Photos' ? 'Older photos'
    : name === 'General' ? 'Our memories'
    : name
);

const photoDate = photo => {
  if (photo.uploadedAt && !Number.isNaN(Date.parse(photo.uploadedAt))) {
    return new Date(photo.uploadedAt);
  }
  const stamp = Number((photo.name || '').match(/^(\d{13})-/)?.[1]);
  return stamp ? new Date(stamp) : null;
};

const groupKey = photo => {
  const date = photoDate(photo);
  return date
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    : 'undated';
};

const groupLabel = key => (
  key === 'undated'
    ? 'A little while ago'
    : new Date(`${key}-01T12:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' })
);


// ---------------------------------------------------------------------------
// Google Identity Services: browser token client
// ---------------------------------------------------------------------------

async function waitForGoogleIdentity() {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (window.google?.accounts?.oauth2) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Google sign-in did not load. Please refresh and try again.');
}

async function getGoogleClientId() {
  if (!googleClientIdPromise) {
    googleClientIdPromise = fetch('/api/youtube-config', { credentials: 'same-origin', cache: 'no-store' })
      .then(async response => {
        const config = await response.json().catch(() => ({}));
        if (!response.ok || !config.clientId) {
          throw new Error(config.error || 'Google Photos sign-in is not configured yet.');
        }
        return config.clientId;
      })
      .catch(error => { googleClientIdPromise = null; throw error; });
  }
  return googleClientIdPromise;
}

async function getGoogleTokenClient() {
  if (googleTokenClient) return googleTokenClient;
  await waitForGoogleIdentity();
  const clientId = await getGoogleClientId();
  if (!googleTokenClient) {
    googleTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: googlePhotosScopes,
      // Replaced for every request below. Keeping the handlers present means a
      // cancelled or blocked popup always rejects instead of hanging forever.
      callback: () => {},
      error_callback: () => {},
    });
  }
  return googleTokenClient;
}


// ---------------------------------------------------------------------------
// Google Photos server connection (shared sign-in, minted tokens)
// ---------------------------------------------------------------------------
//
// Server-side Google Photos sign-in: when the site has a Google client
// secret and a stored refresh token, one sign-in covers every device.
// The server mints short-lived access tokens; the browser never holds
// the refresh token. When the server is not set up (previews, or the
// secret is missing), the gallery falls back to the browser-only
// sign-in it has always used.

async function checkGoogleServerAuth() {
  if (!googleServerStatusPromise) {
    googleServerStatusPromise = fetch('/api/google-auth', { credentials: 'same-origin', cache: 'no-store' })
      .then(async response => {
        const status = await response.json().catch(() => ({}));
        if (!response.ok || !status.ok) {
          throw new Error(status.error || 'Google Photos server sign-in is unavailable.');
        }
        return {
          serverConfigured: Boolean(status.serverConfigured),
          connected: Boolean(status.connected),
        };
      })
      .catch(() => ({ serverConfigured: false, connected: false }));
  }
  const status = await googleServerStatusPromise;
  googleServerConfigured = status.serverConfigured;
  googleServerConnected = status.connected;
  return status;
}

// POST to the server's Google auth endpoint. Every call uses the same
// method, headers and credentials; only the action body differs.
function postGoogleAuth(body) {
  return fetch('/api/google-auth', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  });
}

// Mint a fresh short-lived access token from the server's stored
// connection. The minted token is saved in this browser like any other
// Google token, so a device does not need to mint again until it
// expires.
async function getServerAccessToken() {
  if (googleServerMintPromise) return googleServerMintPromise;
  googleServerMintPromise = (async () => {
    const response = await postGoogleAuth({ action: 'token' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.access_token) {
      if (response.status === 401 || result.connected === false) googleServerConnected = false;
      throw new Error(result.error || 'Google Photos could not refresh our shared connection.');
    }
    googleAccessToken = result.access_token;
    googleTokenExpiresAt = Date.now() + (Number(result.expires_in) || 3600) * 1000;
    googleGrantedScopes = result.scope || '';
    saveGooglePhotosToken(localStorage, {
      accessToken: googleAccessToken,
      expiresIn: Number(result.expires_in) || 3600,
      scope: googleGrantedScopes,
    });
    return googleAccessToken;
  })();
  try {
    return await googleServerMintPromise;
  } finally {
    googleServerMintPromise = null;
  }
}

async function getGoogleCodeClient() {
  if (googleCodeClient) return googleCodeClient;
  await waitForGoogleIdentity();
  const clientId = await getGoogleClientId();
  if (!googleCodeClient) {
    googleCodeClient = google.accounts.oauth2.initCodeClient({
      client_id: clientId,
      scope: googleServerScopes,
      ux_mode: 'popup',
      // The popup hands the code straight to the browser, so there is
      // no redirect back to the site: Google expects this literal
      // value when the server swaps the code for tokens.
      redirect_uri: 'postmessage',
      access_type: 'offline',
      prompt: 'consent',
      callback: () => {},
      error_callback: () => {},
    });
  }
  return googleCodeClient;
}

// Sign in once for every device: Google returns an authorization code,
// the server swaps it for a lasting connection stored on the site, and
// from then on every device mints its own short-lived tokens.
async function connectGooglePhotosServer() {
  const client = await getGoogleCodeClient();
  const code = await new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(
      () => finish(reject, new Error('Google sign-in did not finish in time. Check that pop-ups are allowed, then try again.')),
      120_000,
    );
    function finish(settle, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      settle(value);
    }
    client.callback = response => {
      if (response?.error || !response?.code) {
        finish(reject, new Error(googleAuthMessage(response?.error, response?.error_description)));
        return;
      }
      finish(resolve, response.code);
    };
    client.error_callback = error => {
      finish(reject, new Error(googleAuthMessage(error?.type, error?.message)));
    };
    try {
      client.requestCode();
    } catch (error) {
      finish(reject, new Error(`Google sign-in could not start. ${error?.message || ''}`.trim()));
    }
  });
  const response = await postGoogleAuth({ action: 'exchange', code });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) {
    throw new Error(result.error || 'Google Photos could not finish connecting.');
  }
  googleServerConnected = true;
  return true;
}


// ---------------------------------------------------------------------------
// Access tokens: restore, request, reset
// ---------------------------------------------------------------------------

// Pick up a still-valid token saved in this browser on an earlier visit,
// so the gallery works without asking Google again. Returns the token or ''.
function restoreGooglePhotosToken() {
  if (googleAccessToken && Date.now() < googleTokenExpiresAt - 60_000) return googleAccessToken;
  const stored = readGooglePhotosToken(localStorage, googlePhotosScopes.split(' '));
  if (!stored) return '';
  googleAccessToken = stored.token;
  googleTokenExpiresAt = stored.expiresAt;
  googleGrantedScopes = stored.scope;
  return googleAccessToken;
}

async function getGoogleAccessToken(prompt = '', options = {}) {
  if (!options.force) {
    const restored = restoreGooglePhotosToken();
    if (restored) return restored;
  }
  // Prefer the shared server connection when the site has one: signing
  // in once covers every device, and minting needs no popup. If the
  // server cannot mint (not set up, not connected, connection revoked),
  // fall through to the browser sign-in below.
  try {
    const server = await checkGoogleServerAuth();
    if (server.serverConfigured) {
      try {
        return await getServerAccessToken();
      } catch {
        /* fall through to the browser sign-in below */
      }
    }
  } catch {
    /* fall through to the browser sign-in below */
  }
  if (googlePendingRequest) return googlePendingRequest;
  const client = await getGoogleTokenClient();
  let pending;
  pending = new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(
      () => finish(reject, new Error('Google sign-in did not finish in time. Check that pop-ups are allowed, then try again.')),
      options.timeoutMs || 120_000,
    );
    function finish(settle, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (googlePendingRequest === pending) googlePendingRequest = null;
      settle(value);
    }
    client.callback = response => {
      if (response?.error || !response?.access_token) {
        finish(reject, new Error(googleAuthMessage(response?.error, response?.error_description)));
        return;
      }
      googleAccessToken = response.access_token;
      googleTokenExpiresAt = Date.now() + (Number(response.expires_in) || 3600) * 1000;
      googleGrantedScopes = response.scope || '';
      // Keep the token in this browser so the next visit reuses it while
      // it is still valid. It is never sent to our own server.
      saveGooglePhotosToken(localStorage, {
        accessToken: googleAccessToken,
        expiresIn: Number(response.expires_in) || 3600,
        scope: googleGrantedScopes,
      });
      finish(resolve, googleAccessToken);
    };
    client.error_callback = error => {
      finish(reject, new Error(googleAuthMessage(error?.type, error?.message)));
    };
    // A silent request (prompt: 'none') must not show any Google screen,
    // so it also carries a login hint for our shared account.
    const request = { prompt };
    if (options.loginHint) request.login_hint = options.loginHint;
    try {
      client.requestAccessToken(request);
    } catch (error) {
      finish(reject, new Error(`Google sign-in could not start. ${error?.message || ''}`.trim()));
    }
  });
  googlePendingRequest = pending;
  return pending;
}

function resetGoogleConnection(label = 'Connect our shared Google Photos') {
  googleAccessToken = '';
  googleTokenExpiresAt = 0;
  googleGrantedScopes = '';
  clearGooglePhotosToken(localStorage);
  photos.forEach(photo => {
    if (photo.provider === 'google-photos') {
      photo.url = '';
      photo.fullUrl = '';
      photo.gone = false;
    }
  });
  if (googleConnectButton) googleConnectButton.textContent = label;
}

async function loadGooglePhotoUrls(allowPrompt = false) {
  const googlePhotos = photos.filter(photo => photo.provider === 'google-photos');
  const uniquePhotos = [...new Map(googlePhotos.map(photo => [photo.mediaItemId, photo])).values()];
  if (!uniquePhotos.length) return 0;
  if (!allowPrompt && !restoreGooglePhotosToken()) {
    // No usable token saved from an earlier visit: try to reconnect
    // silently using the shared account's still-valid Google session.
    // This shows no popup and needs no click. If Google needs a person
    // (signed out, third-party cookies blocked, consent revoked), fall
    // back to the Connect button instead of failing loudly.
    try {
      await getGoogleAccessToken('none', { loginHint: googleSharedAccount, timeoutMs: 15_000 });
    } catch {
      resetGoogleConnection('Connect our shared Google Photos');
      return 0;
    }
  }
  const token = await getGoogleAccessToken(allowPrompt ? 'consent' : '');
  const byMediaId = new Map();
  googlePhotos.forEach(photo => {
    if (!byMediaId.has(photo.mediaItemId)) byMediaId.set(photo.mediaItemId, []);
    byMediaId.get(photo.mediaItemId).push(photo);
  });
  async function resolveWave(wave) {
    try {
      await resolveGooglePhotoUrls(fetch, token, wave, byMediaId);
    } catch (error) {
      if (error.status === 401) resetGoogleConnection('Reconnect our shared Google Photos');
      throw new Error(error.message || 'Google Photos could not load our saved photos. Connect the shared account again.');
    }
  }
  // The photos you can see get their images first; the rest resolve
  // in the background and fill in after, so the top of the grid never
  // waits on photos you have not scrolled to yet.
  const { first, rest } = splitVisibleFirst(uniquePhotos);
  await resolveWave(first);
  if (googleConnectButton) googleConnectButton.textContent = 'Google Photos connected ✓';
  render();
  if (rest.length) {
    await resolveWave(rest);
  }
  // Both passes finished without an error, so a photo with still no
  // URL is one the site cannot display — drop it from the grid
  // instead of leaving its tile spinning forever.
  markPhotosWithoutUrlsGone(photos);
  render();
  return uniquePhotos.length;
}


// ---------------------------------------------------------------------------
// Upload form, view tabs, and search wiring
// ---------------------------------------------------------------------------

input.addEventListener('change', () => {
  filename.textContent = input.files?.[0]?.name || 'No photo selected yet';
});

document.getElementById('toggleUpload').addEventListener('click', () => {
  uploadCard.hidden = !uploadCard.hidden;
  if (!uploadCard.hidden) uploadCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

document.querySelectorAll('.gallery-view-tabs [data-mode]').forEach(button => {
  button.addEventListener('click', () => setView(button.dataset.mode));
});

search.addEventListener('input', render);

function setView(mode) {
  viewMode = mode;
  const hash = mode === 'all' ? '' : `#${mode}`;
  if (location.hash !== hash) {
    history.replaceState(null, '', location.pathname + location.search + hash);
  }
  document.querySelectorAll('.gallery-view-tabs [data-mode]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  });
  albumFilters.hidden = mode === 'albums';
  render();
}


// ---------------------------------------------------------------------------
// Rendering: album filters, grid, albums view, tiles
// ---------------------------------------------------------------------------

function renderAlbumFilters() {
  albumFilters.replaceChildren();
  const names = ['all', ...folders.filter(name => name !== 'Old Photos')];
  names.forEach(name => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'album-filter';
    button.textContent = name === 'all' ? 'All memories' : albumName(name);
    button.setAttribute('aria-pressed', String(activeAlbum === name));
    button.addEventListener('click', () => {
      activeAlbum = name;
      renderAlbumFilters();
      render();
    });
    albumFilters.appendChild(button);
  });
}

function itemDate(item) {
  return item.type === 'video' ? new Date(item.uploadedAt) : photoDate(item);
}

function itemKey(item) {
  return item.type === 'video' ? `video:${item.videoId}` : `photo:${item.path}`;
}

function itemAlbum(item) {
  return (item.albums || (item.album ? [item.album] : ['General']))[0] || 'General';
}

function matchesSearch(item, query) {
  return !query || `${item.name || item.title || ''} ${item.path || ''} ${item.uploadedBy || item.uploader || ''} ${(item.albums || []).join(' ')} ${item.album || ''}`.toLowerCase().includes(query);
}

function render() {
  folderView.replaceChildren();
  const query = search.value.trim().toLowerCase();
  if (viewMode === 'albums') {
    renderAlbums(query);
    return;
  }
  const photoItems = photos
    .filter(photo => !photo.gone && viewMode !== 'videos' && matchesSearch(photo, query) && (activeAlbum === 'all' || photo.album === activeAlbum))
    .map(photo => ({ ...photo, type: 'photo' }));
  const videoItems = videos
    .filter(video => viewMode !== 'photos' && matchesSearch(video, query) && (activeAlbum === 'all' || (video.albums || ['General']).includes(activeAlbum)))
    .map(video => ({ ...video, type: 'video' }));
  visibleItems = [...photoItems, ...videoItems]
    .sort((a, b) => (itemDate(b)?.getTime() || 0) - (itemDate(a)?.getTime() || 0));
  visiblePhotos = visibleItems;
  document.getElementById('mediaCount').textContent = `${visibleItems.length} ${visibleItems.length === 1 ? 'memory' : 'memories'}${viewMode === 'videos' ? ' · videos' : viewMode === 'photos' ? ' · photos' : ''}`;
  if (!visibleItems.length) {
    const empty = document.createElement('div');
    empty.className = 'folder-empty';
    empty.textContent = photos.length || videos.length
      ? 'No memories match that search yet.'
      : 'Our shared gallery is ready for its first memory.';
    folderView.appendChild(empty);
    return;
  }
  const groups = new Map();
  visibleItems.forEach(item => {
    const date = itemDate(item);
    const key = date
      ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
      : 'undated';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  });
  [...groups.entries()].forEach(([key, group]) => {
    const section = document.createElement('section');
    section.className = 'photo-section';
    const heading = document.createElement('h2');
    heading.innerHTML = `${escapeHtml(groupLabel(key))}<span>${group.length} ${group.length === 1 ? 'memory' : 'memories'}</span>`;
    const grid = document.createElement('div');
    grid.className = 'grid';
    group.forEach(item => grid.appendChild(makeTile(item)));
    section.append(heading, grid);
    folderView.appendChild(section);
  });
}

function renderAlbums(query) {
  const media = [
    ...photos.filter(photo => !photo.gone).map(photo => ({ ...photo, type: 'photo' })),
    ...videos.map(video => ({ ...video, type: 'video' })),
  ];
  const albums = folders
    .filter(name => name !== 'Old Photos')
    .map(name => ({
      name,
      items: media.filter(item => (item.albums || (item.album ? [item.album] : ['General'])).includes(name) && matchesSearch(item, query)),
    }))
    .filter(album => !query || album.name.toLowerCase().includes(query) || album.items.length);
  document.getElementById('mediaCount').textContent = `${albums.length} ${albums.length === 1 ? 'album' : 'albums'}`;
  if (!albums.length) {
    const empty = document.createElement('div');
    empty.className = 'folder-empty';
    empty.textContent = 'We haven’t made any albums yet.';
    folderView.appendChild(empty);
    return;
  }
  const grid = document.createElement('div');
  grid.className = 'grid album-grid';
  albums.forEach(album => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'album-card';
    const cover = album.items[0];
    const coverUrl = cover?.type === 'video'
      ? `https://i.ytimg.com/vi/${encodeURIComponent(cover.videoId)}/hqdefault.jpg`
      : cover?.url;
    card.innerHTML = coverUrl
      ? `<img src="${escapeHtml(coverUrl)}" alt="" loading="lazy" decoding="async"><span class="album-card-count">${album.items.length}</span>`
      : '<span class="album-card-empty">📁</span>';
    const title = document.createElement('strong');
    title.textContent = albumName(album.name);
    const count = document.createElement('small');
    count.textContent = `${album.items.length} ${album.items.length === 1 ? 'memory' : 'memories'}`;
    card.append(title, count);
    card.addEventListener('click', () => {
      activeAlbum = album.name;
      renderAlbumFilters();
      setView('all');
    });
    grid.appendChild(card);
  });
  folderView.appendChild(grid);
}

function makeTile(photo) {
  const isVideo = photo.type === 'video';
  const tile = document.createElement('div');
  tile.className = 'tile' + (isVideo ? ' video-tile' : '');
  tile.tabIndex = 0;
  tile.dataset.uploadedBy = photo.uploadedBy || photo.uploader || 'Unknown';
  tile.dataset.path = itemKey(photo);
  tile.dataset.date = itemDate(photo)?.toLocaleDateString([], { dateStyle: 'medium' }) || '';
  if (isVideo) tile.dataset.title = photo.title || 'Our video';
  const img = document.createElement('img');
  img.src = isVideo
    ? `https://i.ytimg.com/vi/${encodeURIComponent(photo.videoId)}/hqdefault.jpg`
    : (photo.url || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"%3E%3Crect width="400" height="300" fill="%23e8f4f9"/%3E%3Ctext x="200" y="150" text-anchor="middle" font-size="52"%3E%F0%9F%93%B7%3C/text%3E%3C/svg%3E');
  img.alt = isVideo ? `Video: ${photo.title || 'Our video'}` : `Photo from ${albumName(photo.album)}`;
  img.loading = 'lazy';
  img.decoding = 'async';
  if (isVideo) {
    img.width = 480;
    img.height = 360;
  } else if (Number(photo.width) > 0 && Number(photo.height) > 0) {
    img.width = photo.width;
    img.height = photo.height;
  }
  tile.appendChild(img);
  // A Google photo whose image has not resolved yet shows a loading
  // spinner instead of a blank tile, so you can see it is on its way.
  if (!isVideo && !photo.url) {
    tile.classList.add('tile-loading');
    const spinner = document.createElement('span');
    spinner.className = 'tile-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    tile.appendChild(spinner);
  }
  if (isVideo) {
    const play = document.createElement('span');
    play.className = 'video-play';
    play.innerHTML = '<span aria-hidden="true">▶</span>';
    tile.appendChild(play);
  }
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = '+';
  copy.title = `Add this ${isVideo ? 'video' : 'photo'} to another album`;
  copy.setAttribute('aria-label', 'Add to another album');
  copy.addEventListener('click', async event => {
    event.stopPropagation();
    const target = await siteDialog.prompt(`Add this ${isVideo ? 'video' : 'photo'} to which album? ${folders.filter(x => x !== 'Old Photos').map(albumName).join(', ')}`);
    if (!target) return;
    try {
      const response = await fetch(isVideo ? '/api/youtube-videos' : '/api/gallery', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(isVideo
          ? { action: 'add-to-album', videoId: photo.videoId, album: target.trim() }
          : { action: 'copy-to-album', photoId: photo.id, album: target.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not add that memory to the album.');
      status.textContent = 'Memory added to the album.';
      await loadLibrary();
    } catch (error) {
      status.textContent = error.message;
    }
  });
  tile.appendChild(copy);
  // Photos only: turn this photo into a placeable sticker. The sticker
  // button sits left of the copy button and is always visible (unlike the
  // copy button, which only shows on hover — there is no hover on a phone).
  if (!isVideo) {
    const sticker = document.createElement('button');
    sticker.type = 'button';
    sticker.className = 'sticker-btn';
    sticker.textContent = '🎨';
    sticker.title = 'Turn this photo into a sticker';
    sticker.setAttribute('aria-label', 'Turn this photo into a sticker');
    sticker.addEventListener('click', async event => {
      event.stopPropagation();
      await makeStickerFromPhoto(photo, sticker);
    });
    tile.appendChild(sticker);
  }
  tile.addEventListener('click', () => {
    if (!isVideo && photo.provider === 'google-photos' && !photo.url) {
      status.textContent = 'Connect our shared Google Photos account to view this memory.';
      document.getElementById('googlePhotosConnect').focus();
      return;
    }
    openLightbox(photo);
  });
  tile.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!isVideo && photo.provider === 'google-photos' && !photo.url) {
        status.textContent = 'Connect our shared Google Photos account to view this memory.';
        document.getElementById('googlePhotosConnect').focus();
        return;
      }
      openLightbox(photo);
    }
  });
  return tile;
}

// Turn one gallery photo into a sticker in the 🎨 palette. The choice
// dialog and the final result use the site's own dialog; progress goes to
// the gallery status line and the button itself, so the wait is visible
// while the cutout tool downloads on first use.
async function makeStickerFromPhoto(photo, button) {
  if (!photo.url && !photo.fullUrl) {
    status.textContent = 'Connect our shared Google Photos account to view this memory.';
    document.getElementById('googlePhotosConnect')?.focus();
    return;
  }
  // Start the cutout tool downloading now, while the choice dialog is
  // still open — the wait overlaps deciding instead of starting after.
  // If the choice ends up being the whole photo, the download just
  // caches the tool for the next cut-out.
  warmCutoutTool();
  // Ask how the sticker should look. askStickerStyle falls back to a
  // confirm (then to the whole photo) when the loaded dialog.js is a
  // stale copy without choice(), so the button can never go dead.
  const choice = await askStickerStyle(window.siteDialog);
  if (!choice) return;
  const original = button.textContent;
  button.disabled = true;
  button.textContent = '⏳';
  try {
    const { fellBack } = await makePhotoSticker(photo, {
      user,
      mode: choice,
      onStatus: message => { status.textContent = message; },
    });
    const message = fellBack
      ? 'The cutout did not work, so the whole photo became your sticker instead. Added to your stickers — open the 🎨 palette on any page to place it.'
      : 'Added to your stickers — open the 🎨 palette on any page to place it.';
    status.textContent = message;
    // The palette on this page reloads its stickers when the question-room
    // sync broadcasts, but refresh it directly too so the new sticker
    // shows without waiting.
    if (typeof window.__refreshStickers === 'function') window.__refreshStickers();
    await window.siteDialog?.alert?.(message, { title: 'Sticker added' });
  } catch (error) {
    const message = error?.message || 'Could not make that sticker.';
    status.textContent = message;
    await window.siteDialog?.alert?.(message, { title: 'Sticker' });
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}


// ---------------------------------------------------------------------------
// Storage line and library loading
// ---------------------------------------------------------------------------

// The storage line under the grid; its shared-connection note depends
// on googleServerConnected, which is only known once the Google URLs
// resolve, so it is refreshed again after that finishes.
function updateStorageUsage() {
  // A photo deleted in Google Photos stays registered until its URL fails
  // to resolve, when it is marked gone and drops out of the grid — the
  // counts here must drop it too, or the footer keeps counting a photo
  // that is no longer there.
  const googleCount = photos.filter(photo => photo.provider === 'google-photos' && !photo.gone).length;
  const olderCount = photos.filter(photo => photo.provider !== 'google-photos' && !photo.gone).length;
  const sharedNote = googleServerConnected
    ? ' Our Google Photos connection is shared across our devices, so one sign-in covers both of us.'
    : '';
  document.getElementById('storageUsage').textContent = `Our gallery has ${googleCount} photos saved in Google Photos and ${olderCount} older memories from previous storage.${sharedNote} Google Photos manages the account’s storage allowance.`;
}

async function loadLibrary() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const {
      galleryResponse: response,
      galleryResult: result,
      videoResponse,
      videoResult,
    } = await fetchLibraryLists(fetch);
    if (response.status === 401) {
      if (window.__couplesPreviewBypass) {
        throw new Error('Our photos are not available on this preview — the preview has no login configured.');
      }
      localStorage.removeItem('charlotte-user');
      location.href = 'login.html';
      return;
    }
    if (!response.ok) throw new Error(result.error || 'Could not load our photos.');
    folders = [...new Set([
      ...(result.folders || []),
      ...((videoResult.videos || []).flatMap(video => video.albums || ['General'])),
      'General',
    ])];
    photos = result.photos || [];
    videos = videoResponse?.ok
      ? (videoResult.videos || []).map(video => ({ ...video, albums: video.albums?.length ? video.albums : ['General'] }))
      : [];
    if (!videoResponse?.ok) {
      document.getElementById('videoUploadStatus').textContent = videoResult.error || 'Our video shelf could not load.';
    }
    signedAt = Date.now();
    photos.sort((a, b) => (photoDate(b)?.getTime() || 0) - (photoDate(a)?.getTime() || 0));
    // Show the library now. The B2 photos are already here, and the
    // Google Photos URLs resolve in the background: Google tiles render
    // as placeholders first and fill in when their URLs land
    // (loadGooglePhotoUrls re-renders itself), instead of the whole grid
    // waiting behind the Google sign-in chain.
    renderAlbumFilters();
    render();
    renderUploadFolders();
    updateStorageUsage();
    loadGooglePhotoUrls(false).then(updateStorageUsage).catch(error => {
      status.textContent = error.message;
    });
  })();
  try {
    await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

async function makeThumbnail(file) {
  if (typeof createImageBitmap !== 'function') return null;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const preview = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .84));
    return {
      blob: preview && preview.size < file.size ? preview : null,
      width: bitmap.width,
      height: bitmap.height,
    };
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}


// ---------------------------------------------------------------------------
// Google Photos connect / disconnect buttons
// ---------------------------------------------------------------------------

// Warm up Google sign-in before the first click: the OAuth popup needs the
// browser's user activation, so the click handler should not wait on network
// requests before asking Google for the token.
waitForGoogleIdentity().then(() => getGoogleTokenClient()).catch(() => {});

// Learn whether the site has a shared server-side Google connection, so
// the Connect button offers the one-sign-in path and the Disconnect
// button shows when it is connected. Failures just mean the browser-only
// sign-in below, exactly as before.
checkGoogleServerAuth().then(updateGoogleButtons).catch(() => {});

googleConnectButton?.addEventListener('click', async event => {
  const button = event.currentTarget;
  if (button.disabled) return;
  button.disabled = true;
  button.textContent = 'Connecting…';
  setGoogleStatus('Opening Google sign-in for our shared account…');
  try {
    const server = await checkGoogleServerAuth();
    if (server.serverConfigured) {
      await connectGooglePhotosServer();
      updateGoogleButtons();
      button.textContent = 'Google Photos connected ✓';
      let loaded = 0;
      try {
        loaded = await loadGooglePhotoUrls(false);
      } catch (error) {
        setGoogleStatus(`Connected to Google, but our saved photos could not load yet: ${error.message}`, 'error');
        button.disabled = false;
        return;
      }
      setGoogleStatus(
        loaded
          ? `Our shared Google Photos account is connected on every device now. Showing ${loaded} saved photo${loaded === 1 ? '' : 's'}.`
          : 'Our shared Google Photos account is connected on every device now. Choose albums and save a photo to add the first one.',
        'success',
      );
      return;
    }
    await getGoogleAccessToken('select_account', { force: true });
    const missingScopes = googlePhotosScopes.split(' ').filter(scope => !googleGrantedScopes.includes(scope));
    if (missingScopes.length) {
      resetGoogleConnection();
      throw new Error('Google signed in, but it did not grant photo access. In your own Google Cloud project add photoslibrary.appendonly and photoslibrary.readonly.appcreateddata to the OAuth consent screen, then connect again.');
    }
    button.textContent = 'Google Photos connected ✓';
    let loaded = 0;
    try {
      loaded = await loadGooglePhotoUrls(false);
    } catch (error) {
      setGoogleStatus(`Connected to Google, but our saved photos could not load yet: ${error.message}`, 'error');
      button.disabled = false;
      return;
    }
    setGoogleStatus(
      loaded
        ? `Our shared Google Photos account is connected. Showing ${loaded} saved photo${loaded === 1 ? '' : 's'}.`
        : 'Our shared Google Photos account is connected. Choose albums and save a photo to add the first one.',
      'success',
    );
  } catch (error) {
    button.textContent = 'Connect our shared Google Photos';
    setGoogleStatus(error.message, 'error');
  } finally {
    button.disabled = false;
  }
});

const googleDisconnectButton = document.getElementById('googlePhotosDisconnect');
function updateGoogleButtons() {
  if (googleDisconnectButton) googleDisconnectButton.hidden = !googleServerConnected;
}

googleDisconnectButton?.addEventListener('click', async () => {
  const sure = await siteDialog.confirm(
    'Disconnect our shared Google Photos account? The gallery will ask to connect again on every device, and this site will forget the saved connection.',
    { title: 'Disconnect Google Photos?', confirmText: 'Disconnect', cancelText: 'Keep it connected' },
  );
  if (!sure) return;
  try {
    await postGoogleAuth({ action: 'disconnect' });
  } catch {
    /* the local sign-out below happens either way */
  }
  googleServerConnected = false;
  resetGoogleConnection();
  updateGoogleButtons();
  setGoogleStatus('Google Photos is disconnected. Connect our shared account again to see our saved photos.', 'info');
  render();
});


// ---------------------------------------------------------------------------
// Albums: create, and the upload form's album picker
// ---------------------------------------------------------------------------

createFolder.addEventListener('click', () => {
  const name = folderInput.value.trim();
  if (!name) return;
  if (name.toLowerCase() === 'general' || name.toLowerCase() === 'old photos') {
    status.textContent = 'That album name is already reserved.';
    return;
  }
  if (!folders.some(folder => folder.toLowerCase() === name.toLowerCase())) folders.push(name);
  folderInput.value = '';
  renderUploadFolders();
  renderAlbumFilters();
});

function renderUploadFolders() {
  folderCheckboxes.replaceChildren();
  folders.filter(name => name !== 'Old Photos').forEach(name => {
    const label = document.createElement('label');
    label.className = 'folder-chip';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = name;
    label.append(checkbox, document.createTextNode(name));
    folderCheckboxes.appendChild(label);
  });
  const videoAlbum = document.getElementById('videoAlbum');
  if (videoAlbum) {
    const selected = videoAlbum.value || 'General';
    videoAlbum.replaceChildren(...folders.filter(name => name !== 'Old Photos').map(name => {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = albumName(name);
      return option;
    }));
    if (folders.includes(selected)) videoAlbum.value = selected;
  }
}


// ---------------------------------------------------------------------------
// Photo upload
// ---------------------------------------------------------------------------

form.addEventListener('submit', async event => {
  event.preventDefault();
  const file = input.files?.[0];
  if (!file) return;
  const selected = [...folderCheckboxes.querySelectorAll('input:checked')].map(box => box.value);
  if (!selected.length) {
    status.textContent = 'Choose an album first (or make one above).';
    return;
  }
  const type = file.type.toLowerCase();
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(type) || file.size > 200 * 1024 * 1024) {
    status.textContent = 'Choose a JPEG, PNG, WebP, GIF, or AVIF photo under 200 MB.';
    return;
  }
  const uploadFileName = file.name.normalize('NFKD').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 200) || 'memory';
  uploadButton.disabled = true;
  status.textContent = 'Adding our memory…';
  try {
    let token;
    try {
      // Reuse a saved token or reconnect silently first; only ask the
      // user to connect when Google needs a person.
      token = await getGoogleAccessToken('none', { loginHint: googleSharedAccount, timeoutMs: 15_000 });
    } catch {
      setGoogleStatus('Connect our shared Google Photos account first, then save the photo.', 'error');
      throw new Error('Connect our shared Google Photos account first, then save the photo.');
    }
    const uploadToken = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', 'https://photoslibrary.googleapis.com/v1/uploads');
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('X-Goog-Upload-Content-Type', type);
      xhr.setRequestHeader('X-Goog-Upload-Protocol', 'raw');
      xhr.setRequestHeader('X-Goog-Upload-File-Name', uploadFileName);
      xhr.upload.onprogress = event => {
        if (event.lengthComputable) {
          status.textContent = `Saving our photo to Google Photos… ${Math.floor(event.loaded / event.total * 100)}%`;
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(xhr.responseText.trim());
          return;
        }
        if (xhr.status === 401) resetGoogleConnection('Reconnect our shared Google Photos');
        reject(new Error(xhr.status === 401
          ? 'Our Google Photos connection expired. Connect our shared Google Photos again, then save the photo.'
          : `Google Photos rejected our upload (HTTP ${xhr.status}). ${xhr.responseText.slice(0, 500)}`));
      };
      xhr.onerror = () => reject(new Error('Could not connect to Google Photos. Check our connection and try again.'));
      xhr.onabort = () => reject(new Error('The upload was interrupted. Please try again.'));
      xhr.send(file);
    });
    status.textContent = 'Adding our photo to the gallery…';
    const createResponse = await fetch('https://photoslibrary.googleapis.com/v1/mediaItems:batchCreate', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ newMediaItems: [{ simpleMediaItem: { uploadToken, fileName: uploadFileName } }] }),
    });
    const created = await createResponse.json().catch(() => ({}));
    const item = created.newMediaItemResults?.[0]?.mediaItem;
    if (!createResponse.ok || !item?.id) {
      throw new Error(created.newMediaItemResults?.[0]?.status?.message || created.error?.message || 'Google Photos received the upload but could not add it to our library.');
    }
    const registerResponse = await fetch('/api/gallery', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        action: 'register-google-photo',
        mediaItemId: item.id,
        name: file.name,
        contentType: type,
        size: file.size,
        albums: selected,
      }),
    });
    const registered = await registerResponse.json();
    if (!registerResponse.ok) {
      throw new Error(registered.error || 'Google Photos saved the image, but our gallery could not index it. Refresh before retrying the upload.');
    }
    status.textContent = 'Memory saved to Google Photos and our gallery ✨';
    form.reset();
    filename.textContent = 'No photo selected yet';
    // Just add this photo to the grid: Google already gave us its
    // image address, so the tile shows straight away and nothing else
    // has to load again. Only fall back to a full reload if Google
    // did not return an address for it.
    if (registered.photoId && item.baseUrl) {
      photos.unshift(...buildUploadedPhotoEntries({
        photoId: registered.photoId,
        mediaItemId: item.id,
        baseUrl: item.baseUrl,
        fileName: file.name,
        size: file.size,
        contentType: type,
        uploadedBy: localStorage.getItem('charlotte-user') || 'Unknown',
        uploadedAt: new Date().toISOString(),
        width: item.mediaMetadata?.width,
        height: item.mediaMetadata?.height,
        albums: selected,
      }));
      photos.sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')));
      render();
      updateStorageUsage();
    } else {
      await loadLibrary();
    }
  } catch (error) {
    status.textContent = error.message;
  } finally {
    uploadButton.disabled = false;
  }
});


// ---------------------------------------------------------------------------
// Lightbox
// ---------------------------------------------------------------------------

const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightboxImg');
const lightboxVideo = document.getElementById('lightboxVideo');
const lightboxPfp = document.getElementById('lightboxPfp');
const lightboxName = document.getElementById('lightboxName');

function showLightboxPhoto() {
  if (!visiblePhotos.length) return;
  const photo = visiblePhotos[currentIndex];
  const isVideo = photo.type === 'video';
  lightboxImg.hidden = isVideo;
  lightboxVideo.hidden = !isVideo;
  if (isVideo) {
    lightboxImg.removeAttribute('src');
    lightboxVideo.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(photo.videoId)}?autoplay=1`;
  } else {
    lightboxVideo.removeAttribute('src');
    lightboxImg.src = photo.fullUrl || photo.url;
    lightboxImg.alt = `Photo from ${albumName(photo.album)}`;
  }
  const by = photo.uploadedBy || photo.uploader || 'One of us';
  const date = itemDate(photo);
  const album = itemAlbum(photo);
  lightboxName.textContent = `${by} · ${albumName(album)}${date ? ` · ${date.toLocaleDateString([], { dateStyle: 'medium' })}` : ''}${isVideo ? ` · ${photo.title || 'Our video'}` : ''}`;
  lightboxPfp.src = 'https://ui-avatars.com/api/?name=' + encodeURIComponent(by) + '&background=e8f6ff&color=2873a6&size=128';
  fetch('/api/profile?user=' + encodeURIComponent(by))
    .then(response => response.json())
    .then(profile => { if (profile.url) lightboxPfp.src = profile.url; })
    .catch(() => {});
  lightbox.classList.add('active');
}

function openLightbox(photo) {
  currentIndex = visiblePhotos.findIndex(item => itemKey(item) === itemKey(photo));
  if (currentIndex < 0) currentIndex = 0;
  showLightboxPhoto();
}

function movePhoto(amount) {
  if (!visiblePhotos.length) return;
  currentIndex = (currentIndex + amount + visiblePhotos.length) % visiblePhotos.length;
  showLightboxPhoto();
}

document.getElementById('photoPrev').addEventListener('click', () => movePhoto(-1));
document.getElementById('photoNext').addEventListener('click', () => movePhoto(1));

function closeLightbox() {
  lightbox.classList.remove('active');
  lightboxVideo.removeAttribute('src');
}

document.getElementById('lightboxClose').addEventListener('click', closeLightbox);
lightbox.addEventListener('click', event => { if (event.target === lightbox) closeLightbox(); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeLightbox();
  if (lightbox.classList.contains('active') && event.key === 'ArrowLeft') movePhoto(-1);
  if (lightbox.classList.contains('active') && event.key === 'ArrowRight') movePhoto(1);
});


// ---------------------------------------------------------------------------
// Session bootstrap and periodic refresh
// ---------------------------------------------------------------------------

fetch('/api/auth/session', { cache: 'no-store', credentials: 'same-origin' }).then(async response => {
  const session = await response.json();
  if (!response.ok) {
    if (window.__couplesPreviewBypass) {
      status.textContent = 'Our photos are not available on this preview — the preview has no login configured.';
      return;
    }
    localStorage.removeItem('charlotte-user');
    location.href = 'login.html';
    return;
  }
  user = session.user;
  if (localStorage.getItem('charlotte-user') !== user) localStorage.setItem('charlotte-user', user);
  await loadLibrary();
}).catch(error => {
  status.textContent = error.message || 'Please log in to open our private photos.';
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - signedAt > 12 * 60 * 1000) {
    loadLibrary().catch(error => { status.textContent = error.message; });
  }
});

window.setInterval(() => {
  if (!document.hidden && Date.now() - signedAt > 12 * 60 * 1000) {
    loadLibrary().catch(error => { status.textContent = error.message; });
  }
}, 60 * 1000);

if (['all', 'photos', 'videos', 'albums'].includes(location.hash.slice(1))) {
  setView(location.hash.slice(1));
}

window.refreshGalleryLibrary = () => loadLibrary().catch(error => { status.textContent = error.message; });
