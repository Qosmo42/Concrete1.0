import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const html = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'calendar.html'),
  'utf8'
);

test('calendar modal has no native select for who the event is for', function () {
  assert.doesNotMatch(html, /<select[^>]*id="eventFor"/);
  assert.match(html, /<button[^>]*id="eventForButton"/);
  assert.match(html, /<input type="hidden" id="eventFor"/);
});

test('calendar modal has no native select for repeat either', function () {
  assert.doesNotMatch(html, /<select[^>]*id="eventRepeat"/);
  assert.match(html, /<button[^>]*id="eventRepeatButton"/);
  assert.match(html, /<input type="hidden" id="eventRepeat"/);
});

test('both choice buttons open the site popup, not the browser picker', function () {
  assert.match(html, /eventForButton\.addEventListener\('click'/);
  assert.match(html, /eventRepeatButton\.addEventListener\('click'/);
  assert.match(html, /siteDialog\.choice\('Who is this event for\?'/);
  assert.match(html, /siteDialog\.choice\('How often should it repeat\?'/);
});

test('the For popup offers all three who-it-concerns choices', function () {
  for (const choice of ['Both of us', 'Just Alex', 'Just Chloe']) {
    assert.ok(html.includes(choice), `missing choice: ${choice}`);
  }
});
