import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GOOGLE_PHOTOS_TOKEN_KEY,
  saveGooglePhotosToken,
  readGooglePhotosToken,
  clearGooglePhotosToken,
  googlePhotosTokenHasScopes,
} from '../assets/js/google-photos-token.js';

const REQUIRED = [
  'https://www.googleapis.com/auth/photoslibrary.appendonly',
  'https://www.googleapis.com/auth/photoslibrary.readonly.appcreateddata',
];
const SCOPE_STRING = REQUIRED.join(' ');
const NOW = Date.now();

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: key => { data.delete(key); },
    _data: data,
  };
}

function throwingStorage() {
  return {
    getItem: () => { throw new Error('storage unavailable'); },
    setItem: () => { throw new Error('storage unavailable'); },
    removeItem: () => { throw new Error('storage unavailable'); },
  };
}

test('a saved token reads back while it is still valid', () => {
  const storage = fakeStorage();
  assert.equal(saveGooglePhotosToken(storage, { accessToken: 'ya29.test', expiresIn: 3600, scope: SCOPE_STRING }), true);
  const saved = JSON.parse(storage.getItem(GOOGLE_PHOTOS_TOKEN_KEY));
  assert.equal(saved.token, 'ya29.test');
  assert.equal(saved.scope, SCOPE_STRING);
  const read = readGooglePhotosToken(storage, REQUIRED, NOW);
  assert.equal(read.token, 'ya29.test');
  assert.equal(read.scope, SCOPE_STRING);
  assert.ok(read.expiresAt > NOW);
});

test('read returns null when nothing is stored', () => {
  assert.equal(readGooglePhotosToken(fakeStorage(), REQUIRED, NOW), null);
});

test('read returns null for an expired token', () => {
  const storage = fakeStorage();
  storage.setItem(GOOGLE_PHOTOS_TOKEN_KEY, JSON.stringify({ token: 'ya29.old', expiresAt: NOW - 1000, scope: SCOPE_STRING }));
  assert.equal(readGooglePhotosToken(storage, REQUIRED, NOW), null);
});

test('read treats a token expiring inside the safety skew as unusable', () => {
  const storage = fakeStorage();
  storage.setItem(GOOGLE_PHOTOS_TOKEN_KEY, JSON.stringify({ token: 'ya29.soon', expiresAt: NOW + 30_000, scope: SCOPE_STRING }));
  assert.equal(readGooglePhotosToken(storage, REQUIRED, NOW), null);
});

test('read keeps a token expiring just outside the safety skew', () => {
  const storage = fakeStorage();
  storage.setItem(GOOGLE_PHOTOS_TOKEN_KEY, JSON.stringify({ token: 'ya29.ok', expiresAt: NOW + 61_000, scope: SCOPE_STRING }));
  assert.equal(readGooglePhotosToken(storage, REQUIRED, NOW).token, 'ya29.ok');
});

test('read returns null when a required scope is missing', () => {
  const storage = fakeStorage();
  storage.setItem(GOOGLE_PHOTOS_TOKEN_KEY, JSON.stringify({ token: 'ya29.partial', expiresAt: NOW + 3600_000, scope: REQUIRED[0] }));
  assert.equal(readGooglePhotosToken(storage, REQUIRED, NOW), null);
});

test('read accepts a token whose granted scopes are a superset', () => {
  const storage = fakeStorage();
  storage.setItem(GOOGLE_PHOTOS_TOKEN_KEY, JSON.stringify({ token: 'ya29.wide', expiresAt: NOW + 3600_000, scope: `${SCOPE_STRING} https://www.googleapis.com/auth/photoslibrary` }));
  assert.equal(readGooglePhotosToken(storage, REQUIRED, NOW).token, 'ya29.wide');
});

test('read returns null for malformed or wrong-shaped stored values', () => {
  const bad = ['not json', '42', '"text"', 'null', '[]', JSON.stringify({}), JSON.stringify({ token: 42, expiresAt: NOW + 3600_000, scope: SCOPE_STRING }), JSON.stringify({ token: '', expiresAt: NOW + 3600_000, scope: SCOPE_STRING }), JSON.stringify({ token: 'ya29.x', expiresAt: 'soon', scope: SCOPE_STRING })];
  for (const value of bad) {
    const storage = fakeStorage({ [GOOGLE_PHOTOS_TOKEN_KEY]: value });
    assert.equal(readGooglePhotosToken(storage, REQUIRED, NOW), null, value);
  }
});

test('save refuses a missing token or a non-positive lifetime', () => {
  const storage = fakeStorage();
  assert.equal(saveGooglePhotosToken(storage, { accessToken: '', expiresIn: 3600, scope: SCOPE_STRING }), false);
  assert.equal(saveGooglePhotosToken(storage, { accessToken: 'ya29.x', expiresIn: 0, scope: SCOPE_STRING }), false);
  assert.equal(saveGooglePhotosToken(storage, { accessToken: 'ya29.x', expiresIn: -5, scope: SCOPE_STRING }), false);
  assert.equal(storage.getItem(GOOGLE_PHOTOS_TOKEN_KEY), null);
});

test('clear removes the stored token', () => {
  const storage = fakeStorage();
  saveGooglePhotosToken(storage, { accessToken: 'ya29.test', expiresIn: 3600, scope: SCOPE_STRING });
  assert.equal(clearGooglePhotosToken(storage), true);
  assert.equal(storage.getItem(GOOGLE_PHOTOS_TOKEN_KEY), null);
  assert.equal(readGooglePhotosToken(storage, REQUIRED, NOW), null);
});

test('a storage that throws is tolerated, never fatal', () => {
  const storage = throwingStorage();
  assert.equal(saveGooglePhotosToken(storage, { accessToken: 'ya29.x', expiresIn: 3600, scope: SCOPE_STRING }), false);
  assert.equal(readGooglePhotosToken(storage, REQUIRED, NOW), null);
  assert.equal(clearGooglePhotosToken(storage), false);
});

test('scope checks: exact and superset pass, subset and empty fail', () => {
  assert.equal(googlePhotosTokenHasScopes(SCOPE_STRING, REQUIRED), true);
  assert.equal(googlePhotosTokenHasScopes(`${SCOPE_STRING} extra.scope`, REQUIRED), true);
  assert.equal(googlePhotosTokenHasScopes(REQUIRED[0], REQUIRED), false);
  assert.equal(googlePhotosTokenHasScopes('', REQUIRED), false);
  assert.equal(googlePhotosTokenHasScopes(null, REQUIRED), false);
});
