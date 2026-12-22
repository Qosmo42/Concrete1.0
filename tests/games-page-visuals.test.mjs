import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const games = read('games.html');
const surprisesJs = read('assets/js/surprises.js');
const surprisesCss = read('assets/css/surprises.css');
const avatarJs = read('assets/js/avatar.js');
const presenceJs = read('assets/js/presence.js');
const sw = read('sw.js');

function px(rule, prop) {
  const m = rule.match(new RegExp(`${prop}:\\s*(\\d+)px`));
  assert.ok(m, `${prop} not found in ${rule.slice(0, 60)}`);
  return Number(m[1]);
}

/* ---------------- Token display: one balance, shown once ---------------- */

test('games page has exactly one tokenCount span, so updates can never land in the wrong place', () => {
  const count = (games.match(/id="tokenCount"/g) || []).length;
  assert.equal(count, 1, `expected 1 tokenCount, found ${count}`);
});

test('the floating token badge uses its own id and the updater writes to both spans', () => {
  assert.match(surprisesJs, /id="tokenBadgeCount"/, 'badge span should have the unique id tokenBadgeCount');
  assert.doesNotMatch(surprisesJs, /innerHTML = 'Tokens: <span id="tokenCount">/, 'badge must not reuse the page span id');
  assert.match(surprisesJs, /getElementById\('tokenBadgeCount'\)/, 'updater should write to the badge span');
  assert.match(surprisesJs, /getElementById\('tokenCount'\)/, 'updater should also write to the page span');
});

test('the token bar has no dangling separators and no duplicate back-to-hub link', () => {
  assert.doesNotMatch(games, /&nbsp;\|&nbsp;/, 'token bar should not use | separators');
  assert.doesNotMatch(games, /Back to hub \(fidget balls\)/, 'duplicate back-to-hub link should be gone');
  assert.match(games, /href="ball-course\.html"/, 'ball course link must stay in the token bar');
  assert.match(games, /id="livePresence"/, 'presence line must stay in the token bar');
});

/* ---------------- Top-right rail: nothing overlaps ---------------- */

test('the top-right rail stacks without overlap: profile, badge, spinner', () => {
  // Slice 2: the presence pill is gone (no live presence line in the
  // rebuild), so the rail is profile picture, token badge, spinner.
  // Profile picture: fixed top:16, 48px tall, so it ends at 64px.
  const badge = surprisesCss.match(/\.token-badge\s*{[^}]*}/s)[0];
  const badgeTop = px(badge, 'top');
  assert.ok(badgeTop >= 70, `badge top ${badgeTop}px overlaps the profile picture`);
  // Badge is about 33px tall (padding + one line of text).
  const spinner = surprisesCss.match(/\.fidget-spinner\s*{[^}]*}/s)[0];
  const spinnerTop = px(spinner, 'top');
  assert.ok(spinnerTop >= badgeTop + 33, `spinner top ${spinnerTop}px overlaps the token badge`);
});

/* ---------------- Tabs: a deliberate grid, not ragged rows ---------------- */

test('game tabs use a grid that beats the global flex tabs rule', () => {
  // The games CSS is expanded (one declaration per line) since Slice 11,
  // so these patterns allow whitespace around braces, colons and values.
  assert.match(games, /\.shell \.tabs\s*\{[^}]*display:\s*grid;\s*grid-template-columns:\s*repeat\(5,1fr\)/, 'tabs should be a 5-column grid on desktop');
  assert.match(games, /@media\s*\(max-width:\s*520px\)\s*\{[\s\S]*?\.shell \.tabs\s*\{[^}]*grid-template-columns:\s*repeat\(3,1fr\)/, 'tabs should be a 3-column grid on phones');
});

/* ---------------- Layout: desktop width and compact boxes ---------------- */

test('the shell uses the desktop width instead of a narrow central column', () => {
  assert.match(games, /\.shell\s*\{\s*width:\s*min\(1120px,100%\)/, 'shell should widen to 1120px');
});

test('short games use a compact play area instead of the tall fixed box', () => {
  const compact = (games.match(/class="game-area compact"/g) || []).length;
  assert.equal(compact, 7, `expected 7 compact game areas, found ${compact}`);
});

/* ---------------- Idle previews: no blank box before play ---------------- */

test('the four field games show an idle preview until play starts', () => {
  const idle = (games.match(/class="game-idle"/g) || []).length;
  assert.equal(idle, 4, `expected 4 idle previews, found ${idle}`);
  assert.match(games, /classList\.add\('playing'\)/, 'starting a game should hide its preview');
  const reshown = (games.match(/classList\.remove\('playing'\)/g) || []).length;
  assert.ok(reshown >= 3, `expected at least 3 games to bring the preview back on game over, found ${reshown}`);
});

/* ---------------- Flappy heart: a centred frame with a bird in it ---------------- */

test('the Flappy canvas fills its area and draws an opening frame', () => {
  assert.match(games, /\.canvas-game\s*\{[^}]*width:\s*min\(100%,560px\);\s*height:\s*auto/, 'canvas should scale to the play area');
  assert.match(games, /bird=\{x:60,y:150,vy:0\}/, 'bird should start with a real x position');
  assert.match(games, /draw\(\);\s*\}\)\(\);/, 'the opening frame should be drawn at load');
});

/* ---------------- Controls: consistent, sized to their card ---------------- */

test('action buttons are centred the same way in every panel', () => {
  assert.match(games, /\.panel\s*>\s*\.btn\s*\{\s*display:\s*block;\s*width:\s*max-content;\s*margin:\s*16px auto 0/, 'panel buttons should be centred');
});

test('the number-guess input is wide with a useful placeholder', () => {
  assert.match(games, /\.guess-input\s*\{[^}]*width:\s*200px/, 'guess input should be 200px wide');
  assert.match(games, /id="guessInput"[^>]*placeholder="1–100"/, 'guess input should say the range');
});

test('the dice and tic-tac-toe are sized to fill their cards', () => {
  assert.match(games, /\.dice-area\s*\{[^}]*font-size:\s*4rem/, 'dice should be larger');
  // The wider 300px grid is the later re-declared .ttt-grid block (the
  // first declares 240px); the pattern anchors on the block that opens
  // with max-width so it cannot match the first block.
  assert.match(games, /\.ttt-grid\s*\{\s*max-width:\s*300px/, 'tic-tac-toe grid should be wider');
  assert.match(games, /\.ttt-cell\s*\{\s*height:\s*80px;\s*font-size:\s*2rem/, 'tic-tac-toe cells should be larger');
});

/* ---------------- Readability: darker, slightly larger text ---------------- */

test('intro, status and eyebrow text are darker and larger', () => {
  assert.match(games, /\.intro\s*\{[^}]*color:\s*#41617a;\s*font-size:\s*1\.02rem/, 'intro should be darker and larger');
  assert.match(games, /\.status\s*\{[^}]*color:\s*#5f4a12[^}]*font-size:\s*1rem/, 'status should be darker and larger');
  assert.match(games, /\.hero \.eyebrow\s*\{[^}]*font-size:\s*1\.05rem;\s*letter-spacing:\s*\.22em/, 'eyebrow should be larger with letter spacing');
});

/* ---------------- Version bumps: every changed file is fetched fresh ---------------- */

test('every changed script and style is version-bumped at its load site and in the service worker', () => {
  assert.match(surprisesJs, /surprises\.css\?v=2/, 'surprises.js should load the versioned surprises.css');
  assert.match(avatarJs, /'surprises\.js\?v=4'/, 'avatar.js should load the versioned surprises.js');
  assert.match(avatarJs, /\/assets\/js\/presence\.js\?v=3/, 'avatar.js should load the versioned presence.js');
  assert.match(sw, /\/assets\/js\/presence\.js\?v=3/, 'sw precache should list the versioned presence.js');
  assert.match(sw, /\/assets\/js\/surprises\.js\?v=4/, 'sw precache should list the versioned surprises.js');
  assert.match(sw, /\/assets\/css\/surprises\.css\?v=2/, 'sw precache should list the versioned surprises.css');
  assert.match(sw, /\/assets\/js\/avatar\.js\?v=8/, 'sw precache should list the versioned avatar.js');
  assert.match(sw, /CACHE_NAME = 'couples-v48'/, 'service worker cache should be bumped to v40');
  const stalePages = [];
  for (const file of readdirSync(root)) {
    if (!file.endsWith('.html')) continue;
    if (read(file).includes('avatar.js?v=2')) stalePages.push(file);
  }
  assert.deepEqual(stalePages, [], 'no page should still load avatar.js?v=2');
});
