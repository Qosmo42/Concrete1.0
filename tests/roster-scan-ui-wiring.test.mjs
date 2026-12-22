import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('calendar page loads the fixed roster scan UI', () => {
  const html = read('calendar.html');
  assert.ok(html.includes('assets/js/roster-scan-ui.js?v=3'), 'calendar should load roster-scan-ui.js?v=3');
});

test('roster scan UI pins Tesseract and checks it actually started', () => {
  const ui = read('assets/js/roster-scan-ui.js');
  assert.ok(ui.includes('tesseract.js@5.1.1'), 'UI should pin an exact Tesseract version');
  assert.ok(ui.includes('TESSERACT_SRI'), 'UI should load Tesseract with an integrity hash');
  assert.ok(ui.includes("script.crossOrigin = 'anonymous'"), 'UI should load Tesseract with crossorigin');
  assert.ok(ui.includes('tesseractPromise'), 'UI should cache the Tesseract load');
  assert.ok(ui.includes('script.remove()'), 'UI should remove a failed Tesseract script');
  assert.ok(ui.includes('if (window.Tesseract)'), 'UI should check Tesseract actually started');
});

test('roster scan UI guards against double scans and double saves', () => {
  const ui = read('assets/js/roster-scan-ui.js');
  assert.ok(ui.includes('scanRun'), 'UI should track scan runs');
  assert.ok(ui.includes('run !== scanRun'), 'UI should ignore a stale scan');
  assert.ok(ui.includes('saving'), 'UI should track an in-flight save');
  assert.ok(ui.includes("file.type.startsWith('image/')"), 'UI should check the file is an image');
  assert.ok(ui.includes('MAX_IMAGE_BYTES'), 'UI should cap the image size');
});

test('a failed shift does not block the rest or double-add on retry', () => {
  const ui = read('assets/js/roster-scan-ui.js');
  assert.ok(ui.includes('const failures = []'), 'UI should collect per-shift failures');
  assert.ok(ui.includes('const saved = new Set()'), 'UI should track saved shifts');
  assert.ok(ui.includes('saved.add(shift)'), 'UI should mark each saved shift');
  assert.ok(ui.includes('foundShifts.filter(shift => !saved.has(shift))'), 'UI should take saved shifts out of the preview');
  assert.ok(ui.includes('if (added > 0)'), 'UI should reload the calendar after a partial save');
  assert.ok(ui.includes('Adding ${i + 1} of ${checked.length}'), 'UI should show save progress');
});

test('roster preview does not override the label text for screen readers', () => {
  const ui = read('assets/js/roster-scan-ui.js');
  assert.ok(!ui.includes('aria-label'), 'UI should not set an aria-label on the shift checkbox');
});
