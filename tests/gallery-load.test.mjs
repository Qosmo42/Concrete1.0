import test from 'node:test';
import assert from 'node:assert/strict';

import { fetchLibraryLists, markPhotosWithoutUrlsGone, splitVisibleFirst, resolveGooglePhotoUrls, buildUploadedPhotoEntries, VISIBLE_FIRST_COUNT } from '../assets/js/gallery-load.js';

function fakeResponse(body, { ok = true, status = 200 } = {}) {
  return { ok, status, json: async () => body };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('fetchLibraryLists starts both requests before either resolves', async () => {
  const gallery = deferred();
  const videos = deferred();
  const calls = [];
  const fetchStub = (url) => {
    calls.push(url);
    return url === '/api/gallery' ? gallery.promise : videos.promise;
  };
  const pending = fetchLibraryLists(fetchStub);
  assert.deepEqual(calls, ['/api/gallery', '/api/youtube-videos']);
  gallery.resolve(fakeResponse({ photos: [], folders: [] }));
  videos.resolve(fakeResponse({ videos: [] }));
  const { galleryResult, videoResult, videoResponse } = await pending;
  assert.deepEqual(galleryResult, { photos: [], folders: [] });
  assert.deepEqual(videoResult, { videos: [] });
  assert.equal(videoResponse.ok, true);
});

test('a failing video shelf does not fail the library list', async () => {
  const fetchStub = (url) => (url === '/api/gallery'
    ? Promise.resolve(fakeResponse({ photos: [], folders: [] }))
    : Promise.reject(new Error('video shelf down')));
  const { galleryResult, videoResult, videoResponse } = await fetchLibraryLists(fetchStub);
  assert.deepEqual(galleryResult, { photos: [], folders: [] });
  assert.equal(videoResult.error, 'video shelf down');
  assert.equal(videoResponse, null);
});

test('a failing gallery request rejects', async () => {
  const fetchStub = (url) => (url === '/api/gallery'
    ? Promise.reject(new Error('gallery down'))
    : Promise.resolve(fakeResponse({ videos: [] })));
  await assert.rejects(fetchLibraryLists(fetchStub), /gallery down/);
});

test('a failing gallery request rejects even when the video shelf also fails', async () => {
  const fetchStub = (url) => Promise.reject(new Error(`${url} down`));
  await assert.rejects(fetchLibraryLists(fetchStub), /\/api\/gallery down/);
});

function makePhotos(count, prefix = 'photo') {
  return Array.from({ length: count }, (_, i) => ({ mediaItemId: `${prefix}-${i}`, url: '', fullUrl: '' }));
}

function batchGetStub({ ok = true, status = 200, errorMessage } = {}) {
  const calls = [];
  const fetchStub = async (url) => {
    calls.push(url);
    const ids = new URL(url).searchParams.getAll('mediaItemIds');
    return {
      ok,
      status,
      json: async () => (ok
        ? { mediaItemResults: ids.map(id => ({ mediaItem: { id, baseUrl: `https://example.invalid/${id}` } })) }
        : { error: { message: errorMessage || 'Something broke' } }),
    };
  };
  return { fetchStub, calls };
}

test('splitVisibleFirst takes the first screenful and leaves the rest', () => {
  const photos = makePhotos(20);
  const { first, rest } = splitVisibleFirst(photos);
  assert.equal(first.length, VISIBLE_FIRST_COUNT);
  assert.equal(rest.length, 20 - VISIBLE_FIRST_COUNT);
  assert.deepEqual(first.map(photo => photo.mediaItemId), photos.slice(0, VISIBLE_FIRST_COUNT).map(photo => photo.mediaItemId));
  assert.deepEqual(rest.map(photo => photo.mediaItemId), photos.slice(VISIBLE_FIRST_COUNT).map(photo => photo.mediaItemId));
});

test('splitVisibleFirst keeps everything in the first wave when there are few photos', () => {
  assert.deepEqual(splitVisibleFirst(makePhotos(5)), { first: makePhotos(5), rest: [] });
  assert.deepEqual(splitVisibleFirst([]), { first: [], rest: [] });
});

test('resolveGooglePhotoUrls sets urls on every copy of each resolved photo', async () => {
  const photos = makePhotos(3);
  const duplicate = { mediaItemId: 'photo-1', url: '', fullUrl: '' };
  const byMediaId = new Map([
    ['photo-0', [photos[0]]],
    ['photo-1', [photos[1], duplicate]],
    ['photo-2', [photos[2]]],
  ]);
  const { fetchStub, calls } = batchGetStub();
  const resolved = await resolveGooglePhotoUrls(fetchStub, 'token-1', photos, byMediaId);
  assert.equal(resolved, 3);
  assert.equal(calls.length, 1);
  assert.equal(photos[0].url, 'https://example.invalid/photo-0=w400-h400');
  assert.equal(photos[0].fullUrl, 'https://example.invalid/photo-0=d');
  assert.equal(duplicate.url, 'https://example.invalid/photo-1=w400-h400');
  assert.equal(duplicate.fullUrl, 'https://example.invalid/photo-1=d');
});

test('resolveGooglePhotoUrls batches fifty at a time', async () => {
  const photos = makePhotos(55);
  const byMediaId = new Map(photos.map(photo => [photo.mediaItemId, [photo]]));
  const { fetchStub, calls } = batchGetStub();
  await resolveGooglePhotoUrls(fetchStub, 'token-1', photos, byMediaId);
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[0]).searchParams.getAll('mediaItemIds').length, 50);
  assert.equal(new URL(calls[1]).searchParams.getAll('mediaItemIds').length, 5);
  assert.equal(photos[54].url, 'https://example.invalid/photo-54=w400-h400');
});

test('resolveGooglePhotoUrls throws with the status on a 401', async () => {
  const photos = makePhotos(2);
  const byMediaId = new Map(photos.map(photo => [photo.mediaItemId, [photo]]));
  const { fetchStub } = batchGetStub({ ok: false, status: 401, errorMessage: 'Unauthenticated' });
  await assert.rejects(
    resolveGooglePhotoUrls(fetchStub, 'stale-token', photos, byMediaId),
    (error) => error.status === 401 && /Unauthenticated/.test(error.message),
  );
});

test('resolveGooglePhotoUrls throws the API message on other failures', async () => {
  const photos = makePhotos(2);
  const byMediaId = new Map(photos.map(photo => [photo.mediaItemId, [photo]]));
  const { fetchStub } = batchGetStub({ ok: false, status: 500, errorMessage: 'Google is having a moment' });
  await assert.rejects(resolveGooglePhotoUrls(fetchStub, 'token-1', photos, byMediaId), /Google is having a moment/);
});

test('markPhotosWithoutUrlsGone drops only the photos with no url', () => {
  const photos = [
    { mediaItemId: 'a', url: 'https://example.invalid/a' },
    { mediaItemId: 'b', url: '' },
    { mediaItemId: 'c', url: '', gone: true },
    { mediaItemId: 'd' },
  ];
  assert.equal(markPhotosWithoutUrlsGone(photos), 2);
  assert.equal(photos[0].gone, undefined, 'a photo with a url stays');
  assert.equal(photos[1].gone, true, 'a photo with no url is gone');
  assert.equal(photos[2].gone, true, 'an already-gone photo stays gone');
  assert.equal(photos[3].gone, true, 'a photo with no url field at all is gone');
  assert.equal(markPhotosWithoutUrlsGone(photos), 0, 'a second sweep marks nothing new');
});

test('resolveGooglePhotoUrls marks a deleted photo gone so its tile stops loading forever', async () => {
  const photos = makePhotos(4);
  const byMediaId = new Map(photos.map(photo => [photo.mediaItemId, [photo]]));
  // batchGet answers in the order asked: one good photo, one deleted
  // (NOT_FOUND), one refused (permission — not deletion), one with no
  // media item and no status at all.
  const fetchStub = async (url) => {
    const ids = new URL(url).searchParams.getAll('mediaItemIds');
    assert.deepEqual(ids, ['photo-0', 'photo-1', 'photo-2', 'photo-3']);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        mediaItemResults: [
          { mediaItem: { id: 'photo-0', baseUrl: 'https://example.invalid/photo-0' } },
          { status: { code: 5, message: 'The media item was not found.' } },
          { status: { code: 7, message: 'Permission denied.' } },
          {},
        ],
      }),
    };
  };
  const resolved = await resolveGooglePhotoUrls(fetchStub, 'token-1', photos, byMediaId);
  assert.equal(resolved, 4);
  assert.equal(photos[0].url, 'https://example.invalid/photo-0=w400-h400');
  assert.equal(photos[0].gone, undefined, 'a resolved photo is not gone');
  assert.equal(photos[1].gone, true, 'a NOT_FOUND photo is gone');
  assert.equal(photos[1].url, '', 'a gone photo gets no url');
  assert.equal(photos[2].gone, undefined, 'a permission-denied photo is not deletion — it keeps waiting');
  assert.equal(photos[3].gone, true, 'a result with no media item and no status is gone');
});

test('buildUploadedPhotoEntries makes one entry per album with the photo already showing', function () {
  const entries = buildUploadedPhotoEntries({
    photoId: 'photo-9',
    mediaItemId: 'google-9',
    baseUrl: 'https://example.invalid/photo-9',
    fileName: 'beach day.jpg',
    size: 123456,
    contentType: 'image/jpeg',
    uploadedBy: 'Alex',
    uploadedAt: '2026-12-07T10:00:00.000Z',
    width: '4032',
    height: '3024',
    albums: ['General', 'Summer']
  });
  assert.equal(entries.length, 2);
  assert.equal(entries[0].path, 'photo-9::General');
  assert.equal(entries[1].path, 'photo-9::Summer');
  assert.equal(entries[0].album, 'General');
  assert.equal(entries[0].provider, 'google-photos');
  assert.equal(entries[0].mediaItemId, 'google-9');
  assert.equal(entries[0].url, 'https://example.invalid/photo-9=w400-h400');
  assert.equal(entries[0].fullUrl, 'https://example.invalid/photo-9=d');
  assert.equal(entries[0].width, 4032);
  assert.equal(entries[0].height, 3024);
  assert.equal(entries[0].uploadedBy, 'Alex');
});

test('buildUploadedPhotoEntries cleans the file name the same way the server does', function () {
  const entries = buildUploadedPhotoEntries({
    photoId: 'photo-10',
    mediaItemId: 'google-10',
    baseUrl: 'https://example.invalid/photo-10',
    fileName: '  my\\photo.jpg  ',
    size: 100,
    contentType: 'image/jpeg',
    uploadedBy: 'Chloe',
    uploadedAt: '2026-12-07T10:00:00.000Z',
    width: null,
    height: null,
    albums: ['General']
  });
  assert.equal(entries[0].name, 'myphoto.jpg');
  assert.equal(entries[0].width, null);
});
