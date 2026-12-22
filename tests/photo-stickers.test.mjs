import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKGROUND_REMOVAL_URL,
  STICKER_DATA_URL_LIMIT,
  STICKER_SIZE_STEPS,
  askStickerStyle,
  dataUrlFits,
  downscaleSize,
  fetchPhotoViaProxy,
  loadPhotoBitmap,
  shouldFallbackToWholePhoto,
  sizeStepForAttempt,
  stickerNameFor,
  warmCutoutTool,
} from '../assets/js/photo-stickers.js';

test('downscaleSize keeps the aspect ratio and never upscales', () => {
  assert.deepEqual(downscaleSize(4000, 3000, 512), { width: 512, height: 384 });
  assert.deepEqual(downscaleSize(3000, 4000, 512), { width: 384, height: 512 });
  assert.deepEqual(downscaleSize(512, 512, 512), { width: 512, height: 512 });
  assert.deepEqual(downscaleSize(200, 100, 512), { width: 200, height: 100 });
  assert.deepEqual(downscaleSize(100, 200, 512), { width: 100, height: 200 });
});

test('downscaleSize rounds to whole pixels and never returns zero', () => {
  const size = downscaleSize(3, 1000, 192);
  assert.equal(size.height, 192);
  assert.ok(size.width >= 1);
  assert.deepEqual(downscaleSize(0, 0, 512), { width: 1, height: 1 });
});

test('dataUrlFits enforces the sticker-import server limit', () => {
  assert.equal(dataUrlFits('data:image/webp;base64,AAAA'), true);
  assert.equal(dataUrlFits('x'.repeat(STICKER_DATA_URL_LIMIT)), true);
  assert.equal(dataUrlFits('x'.repeat(STICKER_DATA_URL_LIMIT + 1)), false);
  assert.equal(dataUrlFits('x'.repeat(100), 100), true);
  assert.equal(dataUrlFits('x'.repeat(101), 100), false);
  assert.equal(dataUrlFits(null), false);
  assert.equal(dataUrlFits(undefined), false);
});

test('sizeStepForAttempt walks the encode ladder down and then stops', () => {
  assert.deepEqual(STICKER_SIZE_STEPS, [512, 384, 256, 192]);
  assert.equal(sizeStepForAttempt(0), 512);
  assert.equal(sizeStepForAttempt(1), 384);
  assert.equal(sizeStepForAttempt(2), 256);
  assert.equal(sizeStepForAttempt(3), 192);
  assert.equal(sizeStepForAttempt(4), null);
  assert.equal(sizeStepForAttempt(-1), null);
});

test('stickerNameFor names the sticker after its album and date', () => {
  const name = stickerNameFor({ album: 'Beach day', uploadedAt: '2026-11-30T10:00:00.000Z' });
  assert.ok(name.startsWith('Beach day · '), name);
  assert.ok(name.includes('2026'), name);
  assert.ok(name.length <= 40, name);
});

test('stickerNameFor maps the built-in album names and falls back to Photo', () => {
  assert.ok(stickerNameFor({ album: 'General', uploadedAt: '2026-11-30T10:00:00.000Z' }).startsWith('Our memories · '));
  assert.equal(stickerNameFor({}), 'Photo');
  assert.equal(stickerNameFor({ album: '', uploadedAt: 'not a date' }), 'Photo');
});

test('stickerNameFor never exceeds the server name limit', () => {
  const name = stickerNameFor({ album: 'A very long album name that goes on and on', uploadedAt: '2026-11-30T10:00:00.000Z' });
  assert.ok(name.length <= 40, name);
});

test('a failed cutout falls back to the whole photo', () => {
  assert.equal(shouldFallbackToWholePhoto(new Error('model failed to load')), true);
  assert.equal(shouldFallbackToWholePhoto(new Error('inference failed')), true);
  assert.equal(shouldFallbackToWholePhoto(null), true);
  assert.equal(shouldFallbackToWholePhoto(undefined), true);
});

test('a deliberate cancel never falls back to a whole-photo sticker', () => {
  const cancelled = new Error('cancelled');
  cancelled.name = 'AbortError';
  assert.equal(shouldFallbackToWholePhoto(cancelled), false);
});

test('the cutout library loads from the jsDelivr ESM build', () => {
  // The plain dist file has bare imports (onnxruntime-web) that a browser
  // cannot resolve without an import map; the +esm build rewrites them.
  assert.equal(BACKGROUND_REMOVAL_URL, 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm');
});

test('warmCutoutTool imports the library once and preloads the model', async () => {
  const preloadCalls = [];
  const module = {
    preload: async config => { preloadCalls.push(config); },
    removeBackground: async () => new Blob([]),
  };
  let imports = 0;
  const importer = async url => {
    imports += 1;
    assert.equal(url, BACKGROUND_REMOVAL_URL);
    return module;
  };
  const first = warmCutoutTool(importer);
  const second = warmCutoutTool(importer);
  assert.equal(first, second, 'a second warm-up must reuse the first import');
  assert.equal(await first, module);
  assert.equal(imports, 1, 'the library must be imported once, not once per warm-up');
  assert.deepEqual(preloadCalls, [{ model: 'isnet_quint8' }], 'the model must be preloaded once');
});

test('warmCutoutTool still resolves when the library has no preload (older cached copy)', async () => {
  const module = { removeBackground: async () => new Blob([]) };
  const importer = async () => module;
  assert.equal(await warmCutoutTool(importer), module);
});

test('a failed warm-up is forgotten so the next warm-up retries fresh', async () => {
  let attempts = 0;
  const failing = async () => {
    attempts += 1;
    throw new Error('network down');
  };
  await assert.rejects(warmCutoutTool(failing), /network down/);
  assert.equal(attempts, 1);
  const module = { preload: async () => {} };
  const working = async () => module;
  assert.equal(await warmCutoutTool(working), module);
  // And a different importer always starts its own warm-up.
  let otherImports = 0;
  const other = async () => {
    otherImports += 1;
    return module;
  };
  await warmCutoutTool(other);
  assert.equal(otherImports, 1);
});

test('askStickerStyle uses the choice dialog when it exists', async () => {
  const dialog = { choice: async () => 'cutout' };
  assert.equal(await askStickerStyle(dialog), 'cutout');
  const cancelled = { choice: async () => null };
  assert.equal(await askStickerStyle(cancelled), null);
});

test('askStickerStyle falls back to a confirm when choice() is missing (stale dialog.js)', async () => {
  const confirmed = { confirm: async () => true };
  assert.equal(await askStickerStyle(confirmed), 'whole');
  const declined = { confirm: async () => false };
  assert.equal(await askStickerStyle(declined), null);
});

test('askStickerStyle falls back to the whole photo when no dialog loaded at all', async () => {
  assert.equal(await askStickerStyle(undefined), 'whole');
  assert.equal(await askStickerStyle(null), 'whole');
  assert.equal(await askStickerStyle({}), 'whole');
});

test('fetchPhotoViaProxy returns the proxied photo bytes', async () => {
  const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response(blob, { status: 200, headers: { 'content-type': 'image/jpeg' } });
  };
  const result = await fetchPhotoViaProxy('https://lh3.googleusercontent.com/pw/AAAA=d', fetchImpl);
  // Response.blob() returns a new Blob, so compare its contents.
  assert.equal(result.type, 'image/jpeg');
  assert.equal(result.size, 3);
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), new Uint8Array([0xff, 0xd8, 0xff]));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/sticker-photo');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'same-origin');
  assert.deepEqual(JSON.parse(calls[0].init.body), { url: 'https://lh3.googleusercontent.com/pw/AAAA=d' });
});

test('fetchPhotoViaProxy surfaces the proxy refusal instead of a bare status', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ error: 'That photo comes from a place this site does not serve photos from.' }), { status: 400, headers: { 'content-type': 'application/json' } });
  await assert.rejects(
    fetchPhotoViaProxy('https://evil.example/photo.jpg', fetchImpl),
    error => /does not serve photos/.test(error.message)
  );
  const bareImpl = async () => new Response('nope', { status: 502 });
  await assert.rejects(
    fetchPhotoViaProxy('https://lh3.googleusercontent.com/pw/AAAA=d', bareImpl),
    error => /HTTP 502/.test(error.message)
  );
});

// Node has no createImageBitmap: stub it for the loadPhotoBitmap tests
// and restore whatever was there afterwards.
function stubCreateImageBitmap() {
  const original = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async blob => ({ bitmapFor: blob });
  return () => {
    if (original === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = original;
  };
}

test('loadPhotoBitmap reads the photo straight from the direct fetch', async () => {
  const restore = stubCreateImageBitmap();
  try {
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });
    const fetchImpl = async () => new Response(blob, { status: 200 });
    const bitmap = await loadPhotoBitmap({ fullUrl: 'https://lh3.googleusercontent.com/pw/AAAA=d' }, { fetchImpl });
    assert.deepEqual(bitmap, { bitmapFor: blob });
  } finally {
    restore();
  }
});

test('loadPhotoBitmap falls back to the proxy when the direct read and the image load both fail', async () => {
  const restore = stubCreateImageBitmap();
  try {
    const proxyBlob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const fetchImpl = async () => { throw new TypeError('Failed to fetch'); };
    const fetchViaProxy = async url => {
      assert.equal(url, 'https://lh3.googleusercontent.com/pw/AAAA=d');
      return proxyBlob;
    };
    // No Image in Node, so the <img> fallback fails exactly as it does
    // in a browser without CORS headers — and the proxy is tried next.
    const bitmap = await loadPhotoBitmap({ fullUrl: 'https://lh3.googleusercontent.com/pw/AAAA=d' }, { fetchImpl, fetchViaProxy });
    assert.deepEqual(bitmap, { bitmapFor: proxyBlob });
  } finally {
    restore();
  }
});

test('loadPhotoBitmap surfaces the proxy error when the proxy fails too', async () => {
  const restore = stubCreateImageBitmap();
  try {
    const fetchImpl = async () => { throw new TypeError('Failed to fetch'); };
    const fetchViaProxy = async () => { throw new Error('That photo could not be downloaded.'); };
    // The proxy's own reason reaches the user instead of the generic
    // "could not be read" message, which hid why the sticker failed.
    await assert.rejects(
      loadPhotoBitmap({ fullUrl: 'https://lh3.googleusercontent.com/pw/AAAA=d' }, { fetchImpl, fetchViaProxy }),
      error => /could not be downloaded/.test(error.message)
    );
  } finally {
    restore();
  }
});

test('loadPhotoBitmap only falls back to the generic message when the proxy error has none', async () => {
  const restore = stubCreateImageBitmap();
  try {
    const fetchImpl = async () => { throw new TypeError('Failed to fetch'); };
    const fetchViaProxy = async () => { throw new Error(''); };
    await assert.rejects(
      loadPhotoBitmap({ fullUrl: 'https://lh3.googleusercontent.com/pw/AAAA=d' }, { fetchImpl, fetchViaProxy }),
      error => /could not be read for a sticker/.test(error.message)
    );
  } finally {
    restore();
  }
});

// Like stubCreateImageBitmap, but the decoder rejects so the proxy
// download succeeds and only the decode fails.
function stubFailingCreateImageBitmap(message) {
  const original = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => { throw new Error(message); };
  return () => {
    if (original === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = original;
  };
}

test('loadPhotoBitmap names the download when the proxy bytes will not decode', async () => {
  const restore = stubFailingCreateImageBitmap('The image could not be decoded.');
  try {
    const proxyBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });
    const fetchImpl = async () => { throw new TypeError('Failed to fetch'); };
    const fetchViaProxy = async () => proxyBlob;
    // The download worked, so the error must say what came back
    // (size and type) instead of the generic "could not be read".
    await assert.rejects(
      loadPhotoBitmap({ fullUrl: 'https://lh3.googleusercontent.com/pw/AAAA=d' }, { fetchImpl, fetchViaProxy }),
      error => /That photo downloaded \(3 bytes, image\/jpeg\) but could not be turned into a sticker image \(The image could not be decoded\.\)/.test(error.message)
    );
  } finally {
    restore();
  }
});

test('loadPhotoBitmap still names the download when the decode error has no message', async () => {
  const restore = stubFailingCreateImageBitmap('');
  try {
    const proxyBlob = new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: 'image/png' });
    const fetchImpl = async () => { throw new TypeError('Failed to fetch'); };
    const fetchViaProxy = async () => proxyBlob;
    await assert.rejects(
      loadPhotoBitmap({ fullUrl: 'https://lh3.googleusercontent.com/pw/AAAA=d' }, { fetchImpl, fetchViaProxy }),
      error => /That photo downloaded \(5 bytes, image\/png\) but could not be turned into a sticker image\.$/.test(error.message)
        && !error.message.includes('()')
    );
  } finally {
    restore();
  }
});
