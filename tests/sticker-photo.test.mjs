import test from 'node:test';
import assert from 'node:assert/strict';
import { getGalleryUser, issueSession } from '../functions/api/_gallery-auth.js';
import {
  ALLOWED_STICKER_IMAGE_TYPES,
  MAX_STICKER_PHOTO_BYTES,
  fetchStickerPhoto,
  isAllowedStickerPhotoHost,
  onRequestGet as stickerPhotoGet,
  onRequestPost as stickerPhotoPost
} from '../functions/api/sticker-photo.js';

const sessionSecret = 'test-gallery-session-secret-not-for-production';
const origin = 'https://couples-relationships.pages.dev';
const b2Host = 's3.us-west-000.backblazeb2.com';
const googleUrl = 'https://lh3.googleusercontent.com/pw/AAAA=d';
const b2Url = `https://${b2Host}/chloe-photos/photos/abc.jpg?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=abc`;

function makeEnv(overrides = {}) {
  return {
    GALLERY_SESSION_SECRET: sessionSecret,
    B2_ENDPOINT: `https://${b2Host}`,
    ...overrides
  };
}

async function authedRequest(path, { method = 'POST', body, originHeader = origin } = {}) {
  const token = await issueSession('Alex', sessionSecret);
  return new Request(`${origin}${path}`, {
    method,
    headers: {
      cookie: `gallery_session=${token}`,
      'content-type': 'application/json',
      origin: originHeader
    },
    body: body ? JSON.stringify(body) : undefined
  });
}

function stubResponse({ ok = true, status = 200, url = '', contentType = 'image/jpeg', contentLength = null, bytes = new Uint8Array([0xff, 0xd8, 0xff]) } = {}) {
  const headers = new Headers();
  if (contentType) headers.set('content-type', contentType);
  if (contentLength !== null) headers.set('content-length', String(contentLength));
  return {
    ok, status, url,
    headers,
    arrayBuffer: async () => bytes.buffer,
  };
}

test('the proxy only serves the photo hosts this site already uses', () => {
  const hosts = { b2Host, siteHost: 'couples-relationships.pages.dev' };
  assert.equal(isAllowedStickerPhotoHost('lh3.googleusercontent.com', hosts), true);
  assert.equal(isAllowedStickerPhotoHost('lh4.googleusercontent.com', hosts), true);
  assert.equal(isAllowedStickerPhotoHost('googleusercontent.com', hosts), true);
  assert.equal(isAllowedStickerPhotoHost(b2Host, hosts), true);
  assert.equal(isAllowedStickerPhotoHost('couples-relationships.pages.dev', hosts), true);
});

test('the proxy rejects arbitrary and lookalike hosts', () => {
  const hosts = { b2Host, siteHost: 'couples-relationships.pages.dev' };
  assert.equal(isAllowedStickerPhotoHost('evil.example', hosts), false);
  assert.equal(isAllowedStickerPhotoHost('googleusercontent.com.evil.example', hosts), false);
  assert.equal(isAllowedStickerPhotoHost('lh3.googleusercontent.com.evil.example', hosts), false);
  assert.equal(isAllowedStickerPhotoHost(`x.${b2Host}`, hosts), false);
  assert.equal(isAllowedStickerPhotoHost('couples-relationships.pages.dev.evil.example', hosts), false);
  assert.equal(isAllowedStickerPhotoHost('', hosts), false);
  assert.equal(isAllowedStickerPhotoHost(null, hosts), false);
});

test('the proxy only fetches https photo links', async () => {
  const calls = [];
  const fetchImpl = async url => { calls.push(url); return stubResponse(); };
  await assert.rejects(
    fetchStickerPhoto({ url: 'http://lh3.googleusercontent.com/pw/AAAA=d', b2Host, fetchImpl }),
    error => error.status === 400
  );
  await assert.rejects(
    fetchStickerPhoto({ url: 'not a url', b2Host, fetchImpl }),
    error => error.status === 400
  );
  assert.deepEqual(calls, []);
});

test('the proxy never fetches a disallowed host', async () => {
  const calls = [];
  const fetchImpl = async url => { calls.push(url); return stubResponse(); };
  await assert.rejects(
    fetchStickerPhoto({ url: 'https://evil.example/photo.jpg', b2Host, fetchImpl }),
    error => error.status === 400 && /does not serve photos/.test(error.message)
  );
  assert.deepEqual(calls, []);
});

test('the proxy returns the photo bytes with their image type', async () => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const fetchImpl = async () => stubResponse({ url: googleUrl, bytes });
  const result = await fetchStickerPhoto({ url: googleUrl, b2Host, fetchImpl });
  assert.deepEqual(result.bytes, bytes);
  assert.equal(result.contentType, 'image/jpeg');
  assert.deepEqual(ALLOWED_STICKER_IMAGE_TYPES, ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
});

test('the proxy rejects a response that is not an image', async () => {
  const fetchImpl = async () => stubResponse({ url: googleUrl, contentType: 'text/html', bytes: new Uint8Array([60, 104, 116, 109, 108, 62]) });
  await assert.rejects(
    fetchStickerPhoto({ url: googleUrl, b2Host, fetchImpl }),
    error => error.status === 400 && /not.*image/.test(error.message)
  );
});

test('the proxy rejects an oversize photo before reading the body', async () => {
  let read = false;
  const fetchImpl = async () => ({
    ...stubResponse({ url: googleUrl, contentLength: MAX_STICKER_PHOTO_BYTES + 1 }),
    arrayBuffer: async () => { read = true; return new Uint8Array(0).buffer; },
  });
  await assert.rejects(
    fetchStickerPhoto({ url: googleUrl, b2Host, fetchImpl }),
    error => error.status === 413
  );
  assert.equal(read, false);
});

test('the proxy rejects an oversize photo when the size was not declared', async () => {
  const bytes = new Uint8Array(MAX_STICKER_PHOTO_BYTES + 1);
  const fetchImpl = async () => stubResponse({ url: googleUrl, bytes });
  await assert.rejects(
    fetchStickerPhoto({ url: googleUrl, b2Host, fetchImpl }),
    error => error.status === 413
  );
});

test('the proxy rejects a redirect that lands on another host', async () => {
  const fetchImpl = async () => stubResponse({ url: 'https://evil.example/photo.jpg' });
  await assert.rejects(
    fetchStickerPhoto({ url: googleUrl, b2Host, fetchImpl }),
    error => error.status === 400
  );
});

test('the proxy reports a failed download instead of crashing', async () => {
  const failing = async () => { throw new Error('network down'); };
  await assert.rejects(
    fetchStickerPhoto({ url: googleUrl, b2Host, fetchImpl: failing }),
    error => error.status === 502
  );
  const serverError = async () => stubResponse({ ok: false, status: 500, url: googleUrl });
  await assert.rejects(
    fetchStickerPhoto({ url: googleUrl, b2Host, fetchImpl: serverError }),
    error => error.status === 502
  );
});

test('the sticker-photo endpoint needs the site sign-in', async () => {
  const request = new Request(`${origin}/api/sticker-photo`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ url: googleUrl })
  });
  const response = await stickerPhotoPost({ request, env: makeEnv() });
  assert.equal(response.status, 401);
});

test('the sticker-photo endpoint rejects requests from other sites', async () => {
  const request = await authedRequest('/api/sticker-photo', { body: { url: googleUrl }, originHeader: 'https://evil.example' });
  const response = await stickerPhotoPost({ request, env: makeEnv() });
  assert.equal(response.status, 403);
});

test('the sticker-photo endpoint rejects a missing or disallowed photo link', async () => {
  const env = makeEnv();
  const missing = await authedRequest('/api/sticker-photo', { body: {} });
  assert.equal((await stickerPhotoPost({ request: missing, env })).status, 400);
  const disallowed = await authedRequest('/api/sticker-photo', { body: { url: 'https://evil.example/photo.jpg' } });
  assert.equal((await stickerPhotoPost({ request: disallowed, env })).status, 400);
});

test('the sticker-photo endpoint returns the specific reason when the download fails', async () => {
  const originalFetch = globalThis.fetch;
  try {
    // A network failure at the photo host: a 502 with the specific
    // reason, not the generic "could not be read" message.
    globalThis.fetch = async () => { throw new Error('network down'); };
    const request = await authedRequest('/api/sticker-photo', { body: { url: googleUrl } });
    const response = await stickerPhotoPost({ request, env: makeEnv() });
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error, 'That photo could not be downloaded.');
    // A 500 from the photo host is the same specific reason.
    globalThis.fetch = async () => stubResponse({ ok: false, status: 500, url: googleUrl });
    const second = await authedRequest('/api/sticker-photo', { body: { url: googleUrl } });
    const secondResponse = await stickerPhotoPost({ request: second, env: makeEnv() });
    assert.equal(secondResponse.status, 502);
    assert.equal((await secondResponse.json()).error, 'That photo could not be downloaded.');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('the sticker-photo endpoint serves a B2 photo when the endpoint is configured', async () => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff]);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => stubResponse({ url: b2Url, bytes });
  try {
    const request = await authedRequest('/api/sticker-photo', { body: { url: b2Url } });
    const response = await stickerPhotoPost({ request, env: makeEnv() });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('the sticker-photo endpoint refuses a B2 photo when no B2 endpoint is configured', async () => {
  const request = await authedRequest('/api/sticker-photo', { body: { url: b2Url } });
  const response = await stickerPhotoPost({ request, env: makeEnv({ B2_ENDPOINT: undefined }) });
  assert.equal(response.status, 400);
});

test('the sticker-photo endpoint only answers POST', async () => {
  const response = await stickerPhotoGet();
  assert.equal(response.status, 405);
});
