import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeXml, isValidLogin } from '../src/escape.js';

test('escapeXml escapes the five XML specials', () => {
  assert.equal(escapeXml(`<a href="x" title='y'>&</a>`),
    '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
});

test('escapeXml does not double-escape intent: & becomes &amp; once', () => {
  assert.equal(escapeXml('&amp;'), '&amp;amp;');
});

test('escapeXml handles null, numbers and strips control chars', () => {
  assert.equal(escapeXml(null), '');
  assert.equal(escapeXml(42), '42');
  assert.equal(escapeXml('a\u0000b\u001Fc\td'), 'abc\td');
});

test('isValidLogin accepts real logins and rejects injection attempts', () => {
  assert.ok(isValidLogin('PatelPrem21'));
  assert.ok(isValidLogin('a-b-c'));
  assert.ok(!isValidLogin('-lead'));
  assert.ok(!isValidLogin('double--hyphen'));
  assert.ok(!isValidLogin('<script>'));
  assert.ok(!isValidLogin('a'.repeat(40)));
  assert.ok(!isValidLogin(''));
});
