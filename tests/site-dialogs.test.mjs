import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Every popup on the site must use the site's own dialog (window.siteDialog
// from assets/js/dialog.js), never the browser's alert/confirm/prompt.
// The browser popup is swallowed in some browsers and web views, so a
// confirm there silently does nothing — that is how the mood entry delete
// and the custom-mood delete both broke. This test scans the shipped
// pages and scripts and fails if a native popup call slips back in.

function collectFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      collectFiles(full, out);
    } else if (/\.(html|js)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(source) {
  // Drop /* */ blocks first, then // line comments that sit outside a
  // string. (A // inside a multi-line template literal is treated as a
  // comment start; the scan only looks for real calls, so that can hide
  // a call inside such a literal, never invent one.)
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '');
  return withoutBlocks
    .split('\n')
    .map((line) => {
      let quote = null;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quote) {
          if (ch === '\\') i++;
          else if (ch === quote) quote = null;
        } else if (ch === "'" || ch === '"' || ch === '`') {
          quote = ch;
        } else if (ch === '/' && line[i + 1] === '/') {
          return line.slice(0, i);
        }
      }
      return line;
    })
    .join('\n');
}

const NATIVE_CALL = /(^|[^\w$.])(alert|confirm|prompt)\s*\(/;
const NATIVE_CALL_ON_GLOBAL = /(window|self|globalThis)\.(alert|confirm|prompt)\s*\(/;

function findNativePopups() {
  const files = [
    ...collectFiles(root).filter((f) => f.endsWith('.html')),
    ...collectFiles(path.join(root, 'assets', 'js')),
  ];
  const violations = [];
  for (const file of files) {
    // dialog.js defines the site's own popup API; its method shorthand
    // (alert(message, options) { ...) is not a browser popup call.
    if (path.relative(root, file) === path.join('assets', 'js', 'dialog.js')) continue;
    const code = stripComments(fs.readFileSync(file, 'utf8'));
    code.split('\n').forEach((line, index) => {
      if (NATIVE_CALL.test(line) || NATIVE_CALL_ON_GLOBAL.test(line)) {
        violations.push(`${path.relative(root, file)}:${index + 1}: ${line.trim()}`);
      }
    });
  }
  return violations;
}

test('no page or script calls the browser alert/confirm/prompt', () => {
  assert.deepEqual(findNativePopups(), []);
});

test('dialog.js exposes the site dialog with alert, confirm and prompt', () => {
  const dialog = fs.readFileSync(path.join(root, 'assets', 'js', 'dialog.js'), 'utf8');
  assert.match(dialog, /window\.siteDialog\s*=/);
  assert.match(dialog, /alert\(message/);
  assert.match(dialog, /confirm\(message/);
  assert.match(dialog, /prompt\(message/);
});

test('every delete/remove confirm goes through the site dialog', () => {
  const popupSites = [
    'mood.html',
    'stickers.html',
    'assets/js/bucket-list.js',
    'assets/js/watch-together.js',
    'assets/js/whiteboard.js',
    'assets/js/wishlist.js',
    'assets/js/stickers-overlay.js',
  ];
  for (const rel of popupSites) {
    const source = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(
      source.includes('siteDialog.confirm'),
      `${rel} should confirm through siteDialog.confirm`,
    );
  }
});

test('every page that calls the site dialog directly loads dialog.js', () => {
  const pages = [
    'mood.html',
    'stickers.html',
    'bucket-list.html',
    'watch.html',
    'whiteboard.html',
    'wishlist.html',
  ];
  for (const page of pages) {
    const source = fs.readFileSync(path.join(root, page), 'utf8');
    assert.ok(source.includes('dialog.js'), `${page} should load dialog.js`);
  }
});

test('the sticker overlay loads dialog.js on demand instead of a browser popup', () => {
  const overlay = fs.readFileSync(
    path.join(root, 'assets', 'js', 'stickers-overlay.js'),
    'utf8',
  );
  assert.ok(overlay.includes('ensureSiteDialog'), 'overlay should lazy-load dialog.js');
  assert.ok(
    overlay.includes('assets/js/dialog.js'),
    'overlay should load dialog.js from the site',
  );
});
