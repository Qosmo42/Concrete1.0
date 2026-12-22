import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Dark mode is gone for good. The rebuild (branch rebuild/site-v2, Slice 1)
// has a single light theme: no dark theme, no toggle, no dark colour
// variables, no theme-switching logic anywhere in the rebuilt foundation.
// The rebuild never reads stored theme fields and never mentions dark mode
// in any page, script or stylesheet. One mention is allowed, and only one:
// the question-room worker's cleanup line, which only deletes the old flag
// for anyone who had it on. The worker is not rebuilt in this slice, so
// that line stays until the worker slice removes it.

function collectFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      collectFiles(full, out);
    } else if (/\.(html|js|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

// The worker's cleanup line only deletes the leftover flag, never sets or
// offers it. It stays until the worker slice; everything else is a violation.
function isWorkerCleanupLine(file, line) {
  return (
    file.endsWith(path.join('question-room-worker', 'index.js')) &&
    /delete stored\.darkMode/.test(line)
  );
}

function findDarkMode() {
  const files = [
    ...collectFiles(root).filter((f) => f.endsWith('.html')),
    ...collectFiles(path.join(root, 'assets', 'js')),
    ...collectFiles(path.join(root, 'assets', 'css')),
    path.join(root, 'question-room-worker', 'index.js'),
  ];
  const violations = [];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    source.split('\n').forEach((line, index) => {
      if (/darkMode|dark-mode|Dark mode/i.test(line) && !isWorkerCleanupLine(file, line)) {
        violations.push(`${path.relative(root, file)}:${index + 1}: ${line.trim()}`);
      }
    });
  }
  return violations;
}

test('no page, script, stylesheet or worker mentions dark mode any more', () => {
  assert.deepEqual(findDarkMode(), []);
});

test('dark-mode preview is gone', () => {
  assert.equal(fs.existsSync(path.join(root, 'prototypes', 'preview-darkmode.html')), false);
});

test('hub has no dark-mode toggle', () => {
  const hub = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.doesNotMatch(hub, /darkModeToggle/);
  assert.doesNotMatch(hub, /action: 'dark-mode'/);
});

test('settings has no dark-mode option', () => {
  const profile = fs.readFileSync(path.join(root, 'profile.html'), 'utf8');
  assert.doesNotMatch(profile, /id="darkMode"/);
  assert.doesNotMatch(profile, /darkMode/);
});

test('worker has no dark-mode action and stores no darkMode', () => {
  const worker = fs.readFileSync(path.join(root, 'question-room-worker', 'index.js'), 'utf8');
  assert.doesNotMatch(worker, /action === 'dark-mode'/);
  assert.doesNotMatch(worker, /darkMode: Boolean/);
  assert.doesNotMatch(worker, /darkMode: false/);
});

test('changed assets are versioned the same in pages and the service worker', () => {
  // The /assets/* files are cached for 7 days, so a changed file only
  // reaches browsers when its URL changes. Pages and the precache list
  // must agree on the version, or one of them keeps serving the old file.
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  // theme.css is a bundle source now, not a file any page loads (the
  // prototypes still link it, but the precache does not carry it), so it
  // is not in this list any more.
  for (const asset of ['assets/js/avatar.js', 'assets/js/site-theme.js', 'assets/css/site-bundle.css']) {
    const pageVersion = new RegExp(`${asset.replace(/\//g, '\\/')}\\?v=(\\d+)`);
    const swVersion = new RegExp(`/${asset.replace(/\//g, '\\/')}\\?v=(\\d+)`);
    const pages = collectFiles(root).filter((f) => f.endsWith('.html'));
    const seen = new Set();
    for (const file of pages) {
      const html = fs.readFileSync(file, 'utf8');
      const m = html.match(pageVersion);
      if (m) seen.add(m[1]);
    }
    const swMatch = sw.match(swVersion);
    assert.ok(swMatch, `${asset} is versioned in the service worker precache`);
    assert.deepEqual([...seen], [swMatch[1]], `${asset} version differs between pages and the precache`);
  }
});
