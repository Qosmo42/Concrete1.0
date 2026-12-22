import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Slice 8 — photos and stickers: page/script wiring after the rework.
// Behaviour itself is pinned by gallery-load.test.mjs,
// google-photos-token.test.mjs, google-photos.test.mjs,
// photo-of-the-day.test.mjs, photo-stickers.test.mjs, roster-scan.test.mjs
// and stickers-overlay.test.mjs; these tests pin that the reworked pages
// still load the same scripts, keep the same element IDs, and talk to the
// same APIs.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const pages = ['gallery.html', 'stickers.html'];

test('every slice page loads the shared bundle once and no other shared sheet', () => {
  for (const page of pages) {
    const html = read(page);
    assert.equal(
      (html.match(/site-bundle\.css\?v=5/g) || []).length, 1,
      `${page} should load site-bundle.css?v=5 exactly once`,
    );
    assert.ok(!html.includes('assets/css/theme.css'), `${page} should not load theme.css`);
    assert.ok(!html.includes('assets/css/site-polish.css'), `${page} should not load site-polish.css directly`);
    assert.ok(!html.includes('assets/css/motion.css'), `${page} should not load motion.css directly`);
    assert.ok(!/dark|couple-theme|homeLayout/i.test(html), `${page} should carry no dark-mode/theme/layout code`);
  }
});

test('gallery page keeps its ids, script tags and APIs', () => {
  const html = read('gallery.html');
  assert.ok(html.includes('<script type="module" src="assets/js/gallery.js?v=13"></script>'),
    'gallery should load gallery.js?v=13 as a module');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'gallery should load avatar.js?v=8');
  assert.ok(html.includes('assets/js/dialog.js?v=2'), 'gallery should load dialog.js?v=2');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'gallery should load stickers-overlay.js?v=4');
  assert.ok(html.includes('assets/js/back-to-top.js?v=1'), 'gallery should load back-to-top.js?v=1');
  assert.ok(html.includes('assets/js/gallery-videos.js'), 'gallery should still load gallery-videos.js');
  for (const id of ['photoSearch', 'allPhotosTab', 'photosTab', 'videosTab', 'albumsTab',
    'toggleUpload', 'mediaCount', 'googlePhotosDisclosure', 'googlePhotosConnect',
    'googlePhotosDisconnect', 'googlePhotosStatus', 'storageUsage', 'albumFilters',
    'uploadCard', 'folderCheckboxes', 'newFolderInput', 'createFolderBtn', 'uploadForm',
    'photoInput', 'selectedFileName', 'uploadBtn', 'uploadStatus', 'setupWarning',
    'videoFile', 'fileLabel', 'videoAlbum', 'videoTitle', 'videoDescription',
    'uploadVideo', 'selectedChannel', 'uploadProgress', 'videoUploadStatus',
    'folderView', 'lightbox', 'lightboxClose', 'photoPrev', 'photoNext', 'lightboxImg',
    'lightboxVideo', 'lightboxPfp', 'lightboxName']) {
    assert.ok(html.includes(`id="${id}"`), `gallery is missing #${id}`);
  }
  assert.ok(html.includes('https://accounts.google.com/gsi/client'),
    'gallery should still load the Google sign-in client');
  // Four style blocks, in the original order: the later blocks override the
  // earlier ones, so the hero decoration is cleared only after it is set.
  assert.equal((html.match(/<style>/g) || []).length, 4,
    'gallery should keep its four <style> blocks');
  const set = html.indexOf('content:"✦  ·  ✧  ·  ✦"');
  const cleared = html.indexOf('content:""', set + 1);
  assert.ok(set !== -1 && cleared !== -1 && set < cleared,
    'gallery hero decoration override order changed');
});

test('gallery script imports the bumped helpers and talks to the same APIs', () => {
  const js = read('assets/js/gallery.js');
  assert.ok(js.includes("from './google-photos-token.js?v=1'"),
    'gallery.js should import google-photos-token.js?v=1');
  assert.ok(js.includes("from './photo-stickers.js?v=4'"),
    'gallery.js should import photo-stickers.js?v=4');
  assert.ok(js.includes("from './gallery-load.js?v=6'"),
    'gallery.js should import gallery-load.js?v=6');
  assert.ok(js.includes("localStorage.getItem('charlotte-user')"),
    'gallery.js should still read charlotte-user');
  for (const api of ['/api/gallery', '/api/google-auth', '/api/youtube-videos',
    '/api/auth/session', '/api/profile?user=']) {
    assert.ok(js.includes(api), `gallery.js should still use ${api}`);
  }
});

test('stickers page keeps its ids, sticker list and APIs', () => {
  const html = read('stickers.html');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'stickers should load avatar.js?v=8');
  assert.ok(html.includes('assets/js/dialog.js?v=2'), 'stickers should load dialog.js?v=2');
  for (const id of ['stickerCanvas', 'stickerGrid', 'stickerStatus', 'ownedCount',
    'importedCount', 'stickerFileInput']) {
    assert.ok(html.includes(`id="${id}"`), `stickers is missing #${id}`);
  }
  // All 12 stickers still listed, with the same ids.
  for (const id of ['heart', 'star', 'moon', 'music', 'dice', 'camera', 'lock',
    'trophy', 'wave', 'fire', 'rainbow', 'question']) {
    assert.ok(html.includes(`id:'${id}'`), `stickers is missing the ${id} sticker`);
  }
  assert.ok(html.includes('/api/question-room?view=stickers'),
    'stickers should still load from the question room');
  for (const action of ['sticker-place', 'sticker-move', 'sticker-remove',
    'sticker-delete', 'sticker-import', 'sticker-unlock']) {
    assert.ok(html.includes(`action: '${action}'`),
      `stickers is missing the ${action} action`);
  }
  // The one static inline style became a class in the rework.
  assert.ok(html.includes('class="import-note"'), 'stickers should use .import-note');
  assert.ok(html.includes('.import-note'), 'stickers should define .import-note');
  assert.ok(!html.includes('style="font-size:.8rem'), 'stickers should keep no inline font style');
  // A single merged style block.
  assert.equal((html.match(/<style>/g) || []).length, 1,
    'stickers should have a single <style> block');
});

test('bumped Slice 8 scripts are wired in their pages', () => {
  assert.ok(read('story.html').includes('assets/js/google-photos.js?v=2'),
    'story should load google-photos.js?v=2');
  assert.ok(read('timeline.html').includes('assets/js/google-photos.js?v=2'),
    'timeline should load google-photos.js?v=2');
  assert.ok(read('index.html').includes('assets/js/photo-of-the-day.js?v=3'),
    'hub should load photo-of-the-day.js?v=3');
  assert.ok(read('calendar.html').includes('assets/js/roster-scan-ui.js?v=3'),
    'calendar should load roster-scan-ui.js?v=3');
  assert.ok(read('assets/js/roster-scan-ui.js').includes("from './roster-scan.js?v=3'"),
    'roster-scan-ui.js should import roster-scan.js?v=3');
});

test('service worker cache was bumped and precaches the new scripts', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"),
    'service worker cache is v48 (precached gallery scripts changed)');
  for (const entry of [
    '/assets/js/gallery.js?v=13', '/assets/js/gallery-load.js?v=6',
    '/assets/js/photo-stickers.js?v=4', '/assets/js/google-photos.js?v=2',
  ]) {
    assert.ok(sw.includes(`'${entry}'`), `precache is missing ${entry}`);
  }
  // stickers-overlay.js was already reworked in Slice 2 and did not change.
  assert.ok(sw.includes("'/assets/js/stickers-overlay.js?v=4'"),
    'precache should keep stickers-overlay.js?v=4');
});

test('gallery upload button keeps a solid dark background', () => {
  const html = read('gallery.html');
  const rule = html.match(/^    \.gallery-toolbar>\.button \{[^}]*\}/m);
  assert.ok(rule, 'gallery should still style .gallery-toolbar>.button');
  assert.ok(rule[0].includes('color:#fff'), 'upload button text should stay white');
  // The shared polish layer strips background images from toolbar buttons,
  // so the button needs its own solid colour or the white text is invisible
  // on the pale toolbar (2026-12-15: the button vanished entirely).
  assert.ok(/background-color:#194762/.test(rule[0]),
    'upload button should keep a solid dark background-color fallback');
});
