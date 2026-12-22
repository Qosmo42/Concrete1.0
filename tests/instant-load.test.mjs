// Instant load: nothing the user can see waits on the network, and no
// artificial delay sits between a tap and the next page.
//
// The load path is: page -> app-shell (iframe) -> page again in the frame.
// Every hop used to cost time: a 130ms wait before navigating, a 308
// redirect for the .html form, a 450ms blur/fade-in on the frame, and a
// service worker torn down and reinstalled on every shell load. These
// tests pin the instant behaviour so it cannot creep back.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('in-site taps navigate immediately with no artificial wait', () => {
  const src = read('assets/js/site-frame.js');
  assert.ok(!src.includes('setTimeout'), 'site-frame still waits before navigating');
  assert.ok(src.includes('location.replace('), 'site-frame no longer navigates on tap');
});

test('in-site taps go straight to the clean URL, skipping the 308 hop', () => {
  const src = read('assets/js/site-frame.js');
  assert.ok(
    src.includes(".replace(/\\.html$/i, '')") || src.includes('.replace(/\\.html$/i, "")'),
    'site-frame no longer strips .html from the navigation path'
  );
});

test('top-level pages redirect to the clean shell URL, not the .html form', () => {
  const src = read('assets/js/site-shell-guard.js');
  assert.ok(src.includes('/app-shell?page='), 'guard no longer redirects to the clean shell URL');
  assert.ok(!src.includes('app-shell.html?page='), 'guard still redirects via app-shell.html (308 hop)');
});

test('the shell shows the frame instantly — no fade, blur or slide', () => {
  const shell = read('app-shell.html');
  const frameRule = shell.match(/#siteFrame\{[^}]*\}/);
  assert.ok(frameRule, '#siteFrame rule not found in the shell');
  assert.ok(!frameRule[0].includes('opacity:0'), 'shell still hides the frame until load');
  assert.ok(!frameRule[0].includes('blur('), 'shell still blurs the frame');
  assert.ok(!frameRule[0].includes('translateY'), 'shell still slides the frame in');
  assert.ok(!frameRule[0].includes('transition'), 'shell still transitions the frame in');
});

test('the shell registers the worker once, with no version query and no teardown', () => {
  const shell = read('app-shell.html');
  assert.ok(shell.includes("navigator.serviceWorker.register('/sw.js')"), 'shell no longer registers /sw.js');
  assert.ok(!shell.includes('getRegistrations'), 'shell still fetches registrations to tear the worker down');
  assert.ok(!shell.includes('.unregister()'), 'shell still unregisters the worker on load');
  assert.ok(!shell.includes("register('/sw.js?v="), 'shell still registers a versioned worker URL');
});

test('the guard registers the same unversioned worker', () => {
  const src = read('assets/js/site-shell-guard.js');
  assert.ok(src.includes("register('/sw.js')"), 'guard no longer registers /sw.js');
  assert.ok(!src.includes("register('/sw.js?v="), 'guard still registers a versioned worker URL');
});

test('the worker precaches the shell so it can serve it instantly', () => {
  const src = read('sw.js');
  assert.ok(src.includes("'/app-shell'"), 'sw no longer precaches the shell');
});

test('the hub hero appears at once — no long staggered entrance', () => {
  // Slice 3 moved the hub styles out of index.html into the bundle.
  const bundle = read('assets/css/site-bundle.css');
  assert.ok(!bundle.includes('photo-settle 2.8s'), 'hero photo still settles over 2.8s');
  assert.ok(!bundle.includes('1.2s backwards'), 'hero text still staggers in over 1.2s');
  assert.ok(!bundle.includes('1.05s backwards'), 'hero text still staggers in over 1.05s');
  assert.ok(bundle.includes('photo-settle .8s'), 'hero photo settle was not shortened');
});
