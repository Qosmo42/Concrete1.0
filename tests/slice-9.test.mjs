import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Slice 9 — video and private areas: page/script wiring after the rework,
// plus a behaviour test of the vault's crypto helpers run against the real
// file. The vault's lock/unlock round-trip against live stored data and
// the YouTube upload flow still need a browser check (see REBUILD.md).

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('vault page loads the shared bundle once and no other shared sheet', () => {
  const html = read('vault.html');
  assert.equal((html.match(/site-bundle\.css\?v=5/g) || []).length, 1,
    'vault should load site-bundle.css?v=5 exactly once');
  assert.ok(!html.includes('assets/css/theme.css'), 'vault should not load theme.css');
  assert.ok(!html.includes('assets/css/site-polish.css'), 'vault should not load site-polish.css directly');
  assert.ok(!html.includes('assets/css/motion.css'), 'vault should not load motion.css directly');
  assert.ok(!/dark|couple-theme|homeLayout/i.test(html), 'vault should carry no dark-mode/theme/layout code');
  assert.equal((html.match(/<style>/g) || []).length, 1, 'vault should have a single <style> block');
});

test('vault page keeps its ids and script tags', () => {
  const html = read('vault.html');
  assert.ok(html.includes('<script src="assets/js/vault.js?v=1"></script>'),
    'vault should load vault.js?v=1');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'vault should load avatar.js?v=8');
  assert.ok(html.includes('assets/js/dialog.js?v=2'), 'vault should load dialog.js?v=2');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'vault should load stickers-overlay.js?v=4');
  assert.ok(html.includes('assets/js/format-time.js?v=1'), 'vault should load format-time.js?v=1');
  for (const id of ['pageAnnouncement', 'setupPanel', 'lockPanel', 'safePanel',
    'setupForm', 'setupPassphrase', 'setupConfirm', 'setupStrength', 'setupButton',
    'setupStatus', 'lockIntro', 'unlockForm', 'unlockPassphrase', 'unlockButton',
    'unlockStatus', 'startOverButton', 'entryCount', 'addEntryButton', 'lockButton',
    'searchInput', 'entryList', 'emptyState', 'safeStatus', 'settingsPanel',
    'changeForm', 'newPassphrase', 'newConfirm', 'changeButton', 'changeStatus',
    'eraseButton', 'entryDialog', 'entryForm', 'entryDialogTitle', 'entryTitle',
    'entryUsername', 'entryPassword', 'entryNotes', 'toggleEntryPassword',
    'generatePassword', 'entryStatus', 'cancelEntry', 'saveEntry', 'toast']) {
    assert.ok(html.includes(`id="${id}"`), `vault is missing #${id}`);
  }
  assert.ok(html.includes('Our little safe'), 'vault should keep its title');
  assert.ok(html.includes('It locks itself after five quiet minutes.'),
    'vault should keep the auto-lock note');
});

test('vault script keeps its crypto contract and talks to the same API', () => {
  const js = read('assets/js/vault.js');
  assert.ok(js.includes("new TextEncoder().encode('charlotte-shared-vault-v1')"),
    'vault AAD must stay charlotte-shared-vault-v1');
  assert.ok(js.includes('const ITERATIONS = 310000'), 'vault must still derive with 310000 iterations');
  assert.ok(js.includes('PBKDF2-SHA256'), 'vault must still use PBKDF2-SHA256');
  assert.ok(js.includes('AES-GCM'), 'vault must still use AES-GCM');
  assert.ok(js.includes('const IDLE_MS = 5 * 60 * 1000'), 'vault must still auto-lock after five minutes');
  assert.ok(js.includes('const MAX_CIPHERTEXT = 90000'), 'vault must still cap the ciphertext at 90000 chars');
  assert.ok(js.includes("fetch('/api/vault'"), 'vault should still use /api/vault');
  assert.ok(js.includes("action: 'save'"), 'vault should still save with action save');
  assert.ok(js.includes("action: 'erase'"), 'vault should still erase with action erase');
  assert.ok(js.includes('formatDateTime12h'), 'vault should still format the saved stamp with formatDateTime12h');
  assert.ok(!js.includes('console.log'), 'vault must never log anything (passphrases and contents stay in the tab)');
});

test('videos page is still a redirect into the gallery videos tab', () => {
  const html = read('videos.html');
  assert.ok(html.includes("url=gallery.html#videos"), 'videos should redirect to gallery.html#videos');
  assert.ok(html.includes("location.replace('gallery.html#videos')"),
    'videos should replace the location with gallery.html#videos');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'),
    'videos should load stickers-overlay.js?v=4');
});

test('gallery page loads the reworked video upload script', () => {
  const html = read('gallery.html');
  assert.ok(html.includes('assets/js/gallery-videos.js?v=1'),
    'gallery should load gallery-videos.js?v=1');
});

test('gallery-videos script keeps its upload contract', () => {
  const js = read('assets/js/gallery-videos.js');
  assert.ok(js.includes("fetch('/api/youtube-config'"), 'video upload should still load /api/youtube-config');
  assert.ok(js.includes("fetch('/api/youtube-videos'"), 'video upload should still save to /api/youtube-videos');
  assert.ok(js.includes('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable'),
    'video upload should still use the resumable YouTube upload endpoint');
  assert.ok(js.includes('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true'),
    'video upload should still check the uploader channel');
  assert.ok(js.includes('Upload this as an unlisted video'), 'video upload should still ask for confirmation before uploading');
  assert.ok(js.includes("privacyStatus: 'unlisted'"), 'video upload should still upload as unlisted');
  assert.ok(js.includes("categoryId: '22'"), 'video upload should still use category 22');
  assert.ok(js.includes('16 * 1024 * 1024'), 'video upload should still chunk at 16 MB');
  assert.ok(js.includes("response.status === 308"), 'video upload should still resume on HTTP 308');
  assert.ok(js.includes('window.refreshGalleryLibrary'), 'video upload should still refresh the gallery after upload');
});

test('service worker cache was bumped and precaches the new scripts', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"),
    'service worker cache is v48 (precached vault and video scripts changed)');
  assert.ok(sw.includes("'/assets/js/vault.js?v=1'"), 'precache should carry vault.js?v=1');
  assert.ok(sw.includes("'/assets/js/gallery-videos.js?v=1'"), 'precache should carry gallery-videos.js?v=1');
});

// --- Vault crypto helpers, run against the real file -----------------------
// The helpers live inside vault.js's IIFE, so they are pulled out of the
// file text and evaluated here with node's webcrypto. If the rework ever
// changes a constant or a crypto call, these tests fail loudly.

function extractFunction(src, name) {
  let start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `vault.js should define ${name}`);
  if (src.slice(start - 6, start) === 'async ') start -= 6;
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`could not extract ${name}`);
}

function loadVaultCrypto() {
  const src = read('assets/js/vault.js');
  const consts = [
    "const AAD = new TextEncoder().encode('charlotte-shared-vault-v1');",
    'const ITERATIONS = 310000;',
    'const SALT_BYTES = 16;',
    'const IV_BYTES = 12;',
    'const MAX_CIPHERTEXT = 90000;',
  ];
  for (const line of consts) assert.ok(src.includes(line), `vault.js should keep ${line}`);
  const parts = [...consts];
  for (const name of ['toBase64Url', 'fromBase64Url', 'deriveKey', 'seal', 'unseal', 'cleanEntries']) {
    parts.push(extractFunction(src, name));
  }
  parts.push('return { toBase64Url, fromBase64Url, deriveKey, seal, unseal, cleanEntries, AAD, ITERATIONS, SALT_BYTES, IV_BYTES };');
  return new Function(parts.join('\n'))();
}

const vault = loadVaultCrypto();

test('vault base64url helpers round-trip', () => {
  for (const bytes of [[], [0], [255, 254, 253], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]]) {
    const encoded = vault.toBase64Url(new Uint8Array(bytes));
    assert.ok(!/[+/=]/.test(encoded), 'base64url must not contain +, / or =');
    assert.deepEqual([...vault.fromBase64Url(encoded)], bytes);
  }
});

test('vault seal then unseal round-trips entries with the same passphrase', async () => {
  const passphrase = 'three little words together';
  const salt = crypto.getRandomValues(new Uint8Array(vault.SALT_BYTES));
  const key = await vault.deriveKey(passphrase, salt, vault.ITERATIONS);
  const data = { version: 1, entries: [{ id: '1', title: 'Netflix', username: 'us', password: 'pw', notes: '', createdAt: '2026-12-13T00:00:00.000Z', updatedAt: '2026-12-13T00:00:00.000Z' }], updatedAt: '2026-12-13T00:00:00.000Z' };
  const blob = await vault.seal(key, data, salt, vault.ITERATIONS);
  assert.equal(blob.version, 1);
  assert.equal(blob.kdf, 'PBKDF2-SHA256');
  assert.equal(blob.iterations, 310000);
  const opened = await vault.unseal(blob, passphrase);
  assert.equal(opened.data.entries[0].title, 'Netflix');
  assert.equal(opened.data.entries[0].password, 'pw');
});

test('vault unseal rejects a wrong passphrase and a tampered blob', async () => {
  const salt = crypto.getRandomValues(new Uint8Array(vault.SALT_BYTES));
  const key = await vault.deriveKey('correct horse battery staple', salt, vault.ITERATIONS);
  const blob = await vault.seal(key, { version: 1, entries: [] }, salt, vault.ITERATIONS);
  await assert.rejects(vault.unseal(blob, 'wrong passphrase'));
  const tampered = { ...blob, ciphertext: blob.ciphertext.slice(0, -2) + 'AA' };
  await assert.rejects(vault.unseal(tampered, 'correct horse battery staple'));
  await assert.rejects(vault.unseal({ ...blob, version: 2 }, 'correct horse battery staple'));
  await assert.rejects(vault.unseal({ ...blob, iterations: 99999 }, 'correct horse battery staple'));
  await assert.rejects(vault.unseal(null, 'correct horse battery staple'));
});

test('vault cleanEntries trims and fills messy entries', () => {
  const cleaned = vault.cleanEntries([
    null,
    'not an entry',
    { title: 'x'.repeat(100), username: 'u'.repeat(200), password: 'p'.repeat(250), notes: 'n'.repeat(300) },
    { title: '  ', username: '', password: '', notes: '' },
  ]);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].title.length, 80);
  assert.equal(cleaned[0].username.length, 160);
  assert.equal(cleaned[0].password.length, 200);
  assert.equal(cleaned[0].notes.length, 200);
  assert.equal(cleaned[1].title, 'Untitled login');
  assert.ok(cleaned[0].id && cleaned[1].id);
});
