import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PIN_STORAGE_KEY, readPins, savePins, togglePin, prunePins } from '../assets/js/hub-pins.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function memoryStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value); },
    _store: store,
  };
}

test('readPins returns the saved pins in order', () => {
  const storage = memoryStorage({ [PIN_STORAGE_KEY]: JSON.stringify(['advent.html', 'mood.html']) });
  assert.deepEqual(readPins(storage), ['advent.html', 'mood.html']);
});

test('readPins treats missing, corrupt or wrong-shaped values as no pins', () => {
  assert.deepEqual(readPins(memoryStorage()), []);
  assert.deepEqual(readPins(memoryStorage({ [PIN_STORAGE_KEY]: 'not json' })), []);
  assert.deepEqual(readPins(memoryStorage({ [PIN_STORAGE_KEY]: JSON.stringify({ a: 1 }) })), []);
  assert.deepEqual(readPins(memoryStorage({ [PIN_STORAGE_KEY]: JSON.stringify(['advent.html', 42, '', null]) })), ['advent.html']);
  assert.deepEqual(readPins({ getItem: () => { throw new Error('storage down'); } }), []);
});

test('savePins writes the pins as JSON and never throws', () => {
  const storage = memoryStorage();
  savePins(storage, ['mood.html']);
  assert.equal(storage._store[PIN_STORAGE_KEY], JSON.stringify(['mood.html']));
  assert.doesNotThrow(() => savePins({ setItem: () => { throw new Error('storage full'); } }, ['mood.html']));
});

test('togglePin appends a new pin and removes an existing one in order', () => {
  assert.deepEqual(togglePin([], 'advent.html'), ['advent.html']);
  assert.deepEqual(togglePin(['advent.html', 'mood.html'], 'gallery.html'), ['advent.html', 'mood.html', 'gallery.html']);
  assert.deepEqual(togglePin(['advent.html', 'mood.html'], 'advent.html'), ['mood.html']);
  assert.deepEqual(togglePin(['advent.html'], 'advent.html'), []);
});

test('prunePins drops pins for rows that no longer exist', () => {
  assert.deepEqual(prunePins(['advent.html', 'gone.html', 'mood.html'], ['advent.html', 'mood.html']), ['advent.html', 'mood.html']);
  assert.deepEqual(prunePins([], ['advent.html']), []);
});

test('the hub has a Pinned section at the top of the sections, hidden when empty', () => {
  assert.ok(html.includes('<div class="calm-section pinned-section" id="pinnedSection" hidden>'), 'hub has no hidden pinned section');
  assert.ok(html.includes('<div id="pinnedRows"></div>'), 'pinned section has no rows container');
  assert.ok(
    html.indexOf('id="pinnedSection"') < html.indexOf('<h2 class="calm-section-title">Us</h2>'),
    'pinned section is not before the first section'
  );
  assert.ok(html.includes('assets/js/hub-pins.js?v=4'), 'hub does not load hub-pins.js');
});

test('the pin toggle has a subtle style and a highlighted pinned row', () => {
  // Slice 3 moved the hub styles out of index.html into the bundle.
  const bundle = fs.readFileSync(path.join(root, 'assets', 'css', 'site-bundle.css'), 'utf8');
  assert.ok(bundle.includes('.page-hub .pin-btn'), 'bundle has no pin button style');
  assert.ok(bundle.includes('.page-hub .calm-row.is-pinned'), 'bundle has no pinned row style');
  assert.ok(bundle.includes('.page-hub .calm-row-wrap'), 'bundle has no row wrapper style for the pin button');
  assert.ok(bundle.includes('.page-hub .calm-row.has-pin'), 'bundle has no pinned-row padding for the pin button');
});

test('the pin button sits beside the row link, never inside it', () => {
  const js = fs.readFileSync(path.join(root, 'assets/js/hub-pins.js'), 'utf8');
  assert.ok(js.includes("document.createElement('button')"), 'pin button is not a real button element');
  assert.ok(js.includes('calm-row-wrap'), 'rows are not wrapped so the button sits beside the link');
  assert.ok(!js.includes("row.appendChild(button)"), 'pin button is appended inside the row link');
});

test('the Next up card carries its own pin id so it never collides with the Calendar row', () => {
  assert.ok(html.includes('data-pin-id="next-up"'), 'next-up card has no pin id');
  const calendarRows = html.match(/<a class="calm-row[^>]*href="calendar\.html"/g) || [];
  assert.equal(calendarRows.length, 2, 'expected two calm rows linking to calendar.html');
});
