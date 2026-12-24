import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');

test('firestore.rules begins with default-deny catch-all rule', () => {
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules enforces email verification and bootstrapped admin', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /guddetivishnuvardhanreddy2@gmail\.com/);
});

test('firestore.rules validates document IDs on single-doc paths and prevents self-promotion', () => {
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /request\.resource\.data\.role == 'user' \|\| isAdmin\(\)/);
  assert.match(rulesText, /match \/admins\/\{userId\}[\s\S]*allow create: if isValidId\(userId\)\s*&& isAdmin\(\)/);
});

test('firestore.rules isolates private contact info and bounds snippet fields', () => {
  assert.match(rulesText, /match \/private\/\{docId\}/);
  assert.match(rulesText, /allow list: if isAdmin\(\);/);
  assert.match(rulesText, /data\.code\.size\(\) <= 25000/);
});
