import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// Foundation components (rebuild/site-v2, Slice 2): the shared components
// not rebuilt in Slice 1, the single shared stylesheet, and the removal of
// the reaction line, the presence line, theme presets and alternate home
// layouts. These tests pin the Slice 2 outcomes so a later slice cannot
// silently bring any of it back.

const SHARED_CSS = ['theme.css', 'site-theme.css', 'site-polish.css', 'motion.css'];

// Pages with no shared stylesheet at all, and why that is fine:
//   googledb*.html  Google Search Console verification file, not a page.
//   more-games, videos  meta-refresh redirects to another page.
//   story  self-styled page with its own inline <style>.
//   (original-heart was in this list until the page was removed, 2026-12-22.)
const NO_SHEET_PAGES = new Set([
  'googledb8f094e7c8fd3fa.html',
  'more-games.html',
  'videos.html',
  'story.html',
]);

// Page-scoped stylesheets (one page each, not shared): allowed alongside
// the bundle.
const PAGE_SCOPED_CSS = ['install-prompt.css', 'gallery-media.css'];

function rootPages() {
  return fs.readdirSync(root).filter((f) => f.endsWith('.html'));
}

function stylesheetLinks(html) {
  return [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)].map((m) => m[0]);
}

test('every page loads the single shared stylesheet and no other shared one', () => {
  for (const file of rootPages()) {
    const links = stylesheetLinks(read(file));
    const shared = links.filter((l) => /assets\/css\//.test(l) && !PAGE_SCOPED_CSS.some((c) => l.includes(c)));
    if (NO_SHEET_PAGES.has(file)) {
      assert.deepEqual(shared, [], `${file} should load no shared stylesheet`);
      continue;
    }
    assert.equal(shared.length, 1, `${file} loads ${shared.length} shared stylesheets: ${shared.join(' | ')}`);
    assert.ok(shared[0].includes('assets/css/site-bundle.css?v=5'),
      `${file} should load site-bundle.css?v=5, loads: ${shared[0]}`);
    for (const old of SHARED_CSS) {
      assert.ok(!shared[0].includes(old), `${file} still loads ${old} separately`);
    }
  }
});

test('no page, component script or stylesheet mentions the removed things', () => {
  // The question-room worker still carries the old preference defaults
  // (theme / accent / homeLayout / showReactions / showPresence) until
  // the worker slice; that is out of scope here and scanned separately.
  // The docs (REBUILD.md, parity-sheet.md) discuss the removal in prose.
  const files = [
    ...rootPages(),
    ...fs.readdirSync(path.join(root, 'assets', 'js')).map((f) => `assets/js/${f}`),
    ...fs.readdirSync(path.join(root, 'assets', 'css')).map((f) => `assets/css/${f}`),
  ];
  const banned = [
    'homeLayout', 'layoutFromPrefs',
    'showReactions', 'showPresence',
    'couple-reactions', 'reaction-toggle', 'reaction-picker', 'reaction-status',
    'shared-presence', 'data-couple-theme', 'couple-theme', 'couple-accent',
  ];
  for (const file of files) {
    const source = read(file);
    for (const term of banned) {
      assert.ok(!source.includes(term), `${file} still mentions ${term}`);
    }
  }
});

test('the reaction line is gone: reactions.js deleted, presence.js is music only', () => {
  assert.equal(fs.existsSync(path.join(root, 'assets', 'js', 'reactions.js')), false,
    'reactions.js should be deleted');
  const presence = read('assets/js/presence.js');
  assert.doesNotMatch(presence, /shared-presence/, 'presence.js still builds the presence pill');
  assert.doesNotMatch(presence, /setPresence/, 'presence.js still has the presence updater');
  assert.match(presence, /shared-music/, 'presence.js lost the shared music widget');
  assert.match(presence, /spotify-playback/, 'presence.js lost the playback sync');
  assert.match(presence, /window\.onSpotifyIframeApiReady/, 'presence.js lost the Spotify embed hook');
  // The old showJoinPrompt called remotePlayback, which never existed.
  assert.match(presence, /function remotePlayback/, 'presence.js still calls the undefined remotePlayback');
  const avatar = read('assets/js/avatar.js');
  assert.doesNotMatch(avatar, /reactions\.js\?v=/, 'avatar.js still injects reactions.js');
  assert.doesNotMatch(avatar, /site-polish\.css|site-theme\.css/, 'avatar.js still injects separate stylesheets');
  assert.match(avatar, /presence\.js\?v=3/, 'avatar.js should load presence.js?v=3');
  assert.match(avatar, /site-theme\.js\?v=4/, 'avatar.js should load site-theme.js?v=4');
});

test('settings has no theme, home-layout, reaction or presence controls', () => {
  const profile = read('profile.html');
  for (const gone of ['themeChoice', 'accentChoice', 'homeLayout', 'showReactions', 'showPresence',
    'coupleTheme', 'couple-accent', 'id="darkMode"']) {
    assert.ok(!profile.includes(gone), `profile.html still mentions ${gone}`);
  }
  for (const kept of ['textSize', 'reducedMotion', 'compactLayout', 'playfulExtras',
    'reminderLeadDays', 'reminderTime', 'savePreferences', 'saveSharedAccounts']) {
    assert.ok(profile.includes(kept), `profile.html lost ${kept}`);
  }
});

test('the hub has no home-layout switch any more', () => {
  const hub = read('index.html');
  assert.doesNotMatch(hub, /layoutFromPrefs/, 'index.html still reads the home layout');
  assert.doesNotMatch(hub, /homeLayout/, 'index.html still mentions homeLayout');
  assert.match(hub, /id="hero-calm"/, 'hub lost the calm hero');
  assert.match(hub, /id="main-calm"/, 'hub lost the calm main');
});

test('the shared components keep their contracts', () => {
  const surprises = read('assets/js/surprises.js');
  assert.match(surprises, /tokenBadgeCount/, 'surprises.js lost the token badge');
  assert.match(surprises, /playful-state/, 'surprises.js lost the playful-state read');
  assert.match(surprises, /playful-find/, 'surprises.js lost the find call');
  assert.match(surprises, /playful-fidget/, 'surprises.js lost the fidget call');

  const stickers = read('assets/js/stickers-overlay.js');
  assert.match(stickers, /window\.__renderStickerPalette/, 'stickers-overlay.js lost __renderStickerPalette');
  assert.match(stickers, /window\.__refreshStickers/, 'stickers-overlay.js lost __refreshStickers');
  assert.match(stickers, /\/assets\/js\/dialog\.js\?v=2/, 'stickers-overlay.js should load dialog.js by absolute path');

  const balls = read('assets/js/ui-bouncy-balls.js');
  assert.match(balls, /window\.uiBouncyBalls/, 'ui-bouncy-balls.js lost window.uiBouncyBalls');
  assert.match(balls, /__bouncyBallsLoaded/, 'ui-bouncy-balls.js lost its load guard');
  assert.match(balls, /__bouncyBallsAutoEnable/, 'ui-bouncy-balls.js lost the shell auto-enable flag');
  assert.match(balls, /maxPile: 160/, 'ui-bouncy-balls.js lost the 160-ball pile cap');

  const reminders = read('assets/js/site-reminders.js');
  assert.match(reminders, /special-date-reminder/, 'site-reminders.js lost the reminder banner');
  assert.match(reminders, /CHLOE_ALEX_SPECIAL_DATES/, 'site-reminders.js lost the special-dates read');

  const together = read('assets/js/together.js');
  assert.match(together, /data-together/, 'together.js lost the data-together hook');

  const specialDates = read('assets/js/special-dates.js');
  assert.match(specialDates, /CHLOE_ALEX_SPECIAL_DATES/, 'special-dates.js lost the dates list');
  assert.match(specialDates, /02-11/, 'special-dates.js lost the real anniversary');
  assert.doesNotMatch(specialDates, /03-09/, 'special-dates.js still has a birthday that is not known');
  assert.doesNotMatch(specialDates, /07-21/, 'special-dates.js still has a birthday that is not known');
  assert.doesNotMatch(specialDates, /10-26/, 'special-dates.js still has the old anniversary');

  const motion = read('assets/js/motion.js');
  assert.match(motion, /__calmMotion/, 'motion.js lost __calmMotion');
  assert.match(motion, /dock-away/, 'motion.js lost the dock-away scroll behaviour');

  const emojiRain = read('assets/js/emoji-rain.js');
  assert.match(emojiRain, /emojiDayEmoji/, 'emoji-rain.js lost the emoji of the day');
  assert.match(emojiRain, /emojiRainButton/, 'emoji-rain.js lost the rain button');

  const backToTop = read('assets/js/back-to-top.js');
  assert.match(backToTop, /BACK_TO_TOP_THRESHOLD/, 'back-to-top.js lost its threshold export');
  assert.match(backToTop, /shouldShowBackToTop/, 'back-to-top.js lost its visibility rule');

  const installPrompt = read('assets/js/install-prompt.js');
  assert.match(installPrompt, /__couplesPwa/, 'install-prompt.js lost the testable PWA API');
  assert.match(installPrompt, /installPromptState/, 'install-prompt.js lost installPromptState');
});

test('playful.js is gone: nothing loaded it', () => {
  assert.equal(fs.existsSync(path.join(root, 'assets', 'js', 'playful.js')), false,
    'playful.js should be deleted (no page loaded it)');
  assert.equal(fs.existsSync(path.join(root, 'assets', 'css', 'playful.css')), false,
    'playful.css should be deleted (only playful.js loaded it)');
});

test('the service worker precache matches the Slice 2 file set', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"), 'service worker cache is not v39');
  for (const gone of ['reactions.js', 'playful.js', 'playful.css',
    '/assets/css/theme.css', '/assets/css/site-polish.css',
    '/assets/css/site-theme.css', '/assets/css/motion.css']) {
    assert.ok(!sw.includes(gone), `precache still lists ${gone}`);
  }
  for (const kept of ['/assets/css/site-bundle.css?v=5', '/assets/js/avatar.js?v=8',
    '/assets/js/site-shell.js?v=16', '/assets/js/site-theme.js?v=4',
    '/assets/js/presence.js?v=3', '/assets/js/stickers-overlay.js?v=4']) {
    assert.ok(sw.includes(`'${kept}'`), `precache is missing ${kept}`);
  }
});

test('the display-preference styles no longer hide a reaction or presence line', () => {
  const themeCss = read('assets/css/site-theme.css');
  assert.doesNotMatch(themeCss, /show-reactions|show-presence/, 'site-theme.css still hides the removed lines');
  assert.match(themeCss, /data-text-size/, 'site-theme.css lost the text-size rule');
  assert.match(themeCss, /data-compact-layout/, 'site-theme.css lost the compact-layout rule');
  assert.match(themeCss, /data-reduced-motion/, 'site-theme.css lost the reduced-motion rule');
  const bundle = read('assets/css/site-bundle.css');
  assert.doesNotMatch(bundle, /couple-reactions|shared-presence/, 'bundle still carries the removed line styles');
  assert.match(bundle, /#shared-music/, 'bundle lost the shared music styles');
});
