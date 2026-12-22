import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// google-photos.js is a classic script (an IIFE that sets
// window.GooglePhotos), so load it in a sandbox with a stubbed fetch.
const SOURCE = readFileSync(new URL('../assets/js/google-photos.js', import.meta.url), 'utf8');

function loadGooglePhotos(fetchImpl) {
  // The vm context only has ECMAScript intrinsics: Node globals the
  // module uses (fetch, URLSearchParams) must be passed in.
  const sandbox = { window: {}, fetch: fetchImpl, URLSearchParams };
  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox);
  return sandbox.window.GooglePhotos;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function makeFetch({ mintStatus = 200, mintBody = { ok: true, access_token: 'ya29.test-token', expires_in: 3600, scope: 'photos' }, batchStatus = 200, batchBody = null } = {}) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push(String(url));
    if (String(url).includes('/api/google-auth')) {
      return jsonResponse(mintBody, mintStatus);
    }
    const requested = new URL(String(url)).searchParams.getAll('mediaItemIds');
    const results = batchBody !== null && batchBody !== undefined
      ? batchBody
      : requested.map(id => ({ mediaItem: { id, baseUrl: `https://lh3.googleusercontent.com/${id}` } }));
    return jsonResponse({ mediaItemResults: results }, batchStatus);
  };
  return { fetchImpl, calls };
}

const GOOGLE_PHOTO = { id: 'photo-1', provider: 'google-photos', mediaItemId: 'AF1QipOabc123' };
const B2_PHOTO = { id: 'photo-2', provider: 'b2', url: 'https://example.b2/photo.jpg', fullUrl: 'https://example.b2/photo.jpg' };

test('resolvePhotoUrls mints from the server and resolves Google URLs', async () => {
  const { fetchImpl, calls } = makeFetch();
  const GooglePhotos = loadGooglePhotos(fetchImpl);
  const photos = [{ ...GOOGLE_PHOTO }, { ...GOOGLE_PHOTO, id: 'photo-1b' }, { ...B2_PHOTO }];
  const resolved = await GooglePhotos.resolvePhotoUrls(photos, false);
  assert.equal(resolved, 1);
  assert.equal(photos[0].url, 'https://lh3.googleusercontent.com/AF1QipOabc123=w400-h400');
  assert.equal(photos[0].fullUrl, 'https://lh3.googleusercontent.com/AF1QipOabc123=d');
  // The duplicate mediaItemId shares the resolution.
  assert.equal(photos[1].url, photos[0].url);
  // B2 photos are left alone.
  assert.equal(photos[2].url, 'https://example.b2/photo.jpg');
  // One mint + one batchGet, not one batch per photo.
  assert.equal(calls.filter(url => url.includes('/api/google-auth')).length, 1);
  assert.equal(calls.filter(url => url.includes('mediaItems:batchGet')).length, 1);
});

test('resolvePhotoUrls returns 0 without failing when the server cannot mint', async () => {
  const { fetchImpl } = makeFetch({ mintStatus: 409, mintBody: { error: 'Google Photos is not connected yet.' } });
  const GooglePhotos = loadGooglePhotos(fetchImpl);
  const photos = [{ ...GOOGLE_PHOTO }];
  const resolved = await GooglePhotos.resolvePhotoUrls(photos, false);
  assert.equal(resolved, 0);
  assert.equal(photos[0].url, undefined);
});

test('resolvePhotoUrls with no Google photos never calls the server', async () => {
  const { fetchImpl, calls } = makeFetch();
  const GooglePhotos = loadGooglePhotos(fetchImpl);
  const resolved = await GooglePhotos.resolvePhotoUrls([{ ...B2_PHOTO }], false);
  assert.equal(resolved, 0);
  assert.deepEqual(calls, []);
});

test('getAccessToken reuses the minted token and mints again when forced', async () => {
  const { fetchImpl, calls } = makeFetch();
  const GooglePhotos = loadGooglePhotos(fetchImpl);
  assert.equal(await GooglePhotos.getAccessToken(), 'ya29.test-token');
  assert.equal(await GooglePhotos.getAccessToken(), 'ya29.test-token');
  assert.equal(calls.filter(url => url.includes('/api/google-auth')).length, 1);
  assert.equal(GooglePhotos.isConnected(), true);
  assert.equal(await GooglePhotos.getAccessToken('', { force: true }), 'ya29.test-token');
  assert.equal(calls.filter(url => url.includes('/api/google-auth')).length, 2);
});

test('a 401 from batchGet resets the token and throws', async () => {
  const { fetchImpl } = makeFetch({ batchStatus: 401, batchBody: [] });
  const GooglePhotos = loadGooglePhotos(fetchImpl);
  const photos = [{ ...GOOGLE_PHOTO }];
  await assert.rejects(
    () => GooglePhotos.resolvePhotoUrls(photos, true),
    /Google Photos could not load our saved photos/
  );
  assert.equal(GooglePhotos.isConnected(), false);
});
