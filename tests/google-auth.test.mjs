import test from 'node:test';
import assert from 'node:assert/strict';
import { getGalleryUser, issueSession } from '../functions/api/_gallery-auth.js';
import {
  GOOGLE_PHOTOS_SCOPES,
  GOOGLE_SERVER_SCOPES,
  decryptRefreshToken,
  encryptRefreshToken,
  exchangeAuthCode,
  getStoredGoogleAuth,
  onRequestGet as googleAuthGet,
  onRequestPost as googleAuthPost,
  refreshAccessToken,
  serverAuthConfigured
} from '../functions/api/google-auth.js';

const sessionSecret = 'test-gallery-session-secret-not-for-production';
const clientSecret = 'test-google-client-secret-not-for-production';
const clientId = '123456789012-test.apps.googleusercontent.com';
const origin = 'https://couples-relationships.pages.dev';
const scopes = GOOGLE_SERVER_SCOPES.join(' ');
const photosScopes = GOOGLE_PHOTOS_SCOPES.join(' ');

// In-memory D1 stand-in for the google_auth table, same shape as the
// whiteboard tests' FakeD1: prepare/bind/first/run for the SQL used.
class FakeGoogleAuthD1 {
  constructor() {
    this.tableExists = false;
    this.row = null;
  }

  prepare(sql) {
    const self = this;
    const stmt = {
      _args: [],
      bind(...args) { stmt._args = args; return stmt; },
      first: async () => {
        if (!self.tableExists) throw new Error('no such table: google_auth');
        return self.row;
      },
      run: async () => {
        if (/^\s*CREATE TABLE/i.test(sql)) {
          self.tableExists = true;
          return { meta: { changes: 0 } };
        }
        if (!self.tableExists) throw new Error('no such table: google_auth');
        if (/^\s*UPDATE/i.test(sql)) {
          if (!self.row) return { meta: { changes: 0 } };
          const [refresh_token, scope, updated_at] = stmt._args;
          self.row = { refresh_token, scope, updated_at };
          return { meta: { changes: 1 } };
        }
        if (/^\s*INSERT/i.test(sql)) {
          if (self.row) throw new Error('UNIQUE constraint failed: google_auth.id');
          const [refresh_token, scope, updated_at] = stmt._args;
          self.row = { refresh_token, scope, updated_at };
          return { meta: { changes: 1 } };
        }
        if (/^\s*DELETE/i.test(sql)) {
          const had = Boolean(self.row);
          self.row = null;
          return { meta: { changes: had ? 1 : 0 } };
        }
        return { meta: { changes: 0 } };
      }
    };
    return stmt;
  }
}

function roomBinding() {
  return {
    idFromName: name => name,
    get: () => ({
      fetch: async () => new Response(JSON.stringify({ ok: true, clientId }), { status: 200 })
    })
  };
}

function makeEnv(overrides = {}) {
  return {
    WHITEBOARD_DB: new FakeGoogleAuthD1(),
    GOOGLE_OAUTH_CLIENT_SECRET: clientSecret,
    GALLERY_SESSION_SECRET: sessionSecret,
    QUESTION_ROOM: roomBinding(),
    GALLERY_INTERNAL_SECRET: 'test-gallery-internal-secret-not-for-production',
    ...overrides
  };
}

async function authedRequest(path, { method = 'GET', body, user = 'Alex' } = {}) {
  const token = await issueSession(user, sessionSecret);
  return new Request(`${origin}${path}`, {
    method,
    headers: {
      cookie: `gallery_session=${token}`,
      'content-type': 'application/json',
      origin
    },
    body: body ? JSON.stringify(body) : undefined
  });
}

async function postAction(env, action, extra = {}) {
  const request = await authedRequest('/api/google-auth', { method: 'POST', body: { action, ...extra } });
  const response = await googleAuthPost({ request, env });
  return { response, body: await response.json().catch(() => ({})) };
}

// Stub Google's token endpoint. `behaviour` decides what the token
// endpoint returns; every call is recorded so tests can check the
// request shape (grant type, redirect_uri, client secret) without
// ever sending a real token anywhere.
function googleStub(behaviour) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const params = new URLSearchParams(init?.body || '');
    const call = { url: String(url), params: Object.fromEntries(params.entries()) };
    calls.push(call);
    return behaviour(call);
  };
  return { calls, fetchImpl };
}

function tokenOk({ refreshToken = 'test-refresh-token', accessToken = 'ya29.test-access-token', scope = scopes } = {}) {
  return new Response(JSON.stringify({
    access_token: accessToken,
    expires_in: 3600,
    refresh_token: refreshToken,
    scope,
    token_type: 'Bearer'
  }), { status: 200 });
}

function googleErrorResponse(error, description) {
  return new Response(JSON.stringify({ error, error_description: description }), { status: 400 });
}

// Runs `fn` with global fetch stubbed to `impl`, then restores it.
async function withFetch(impl, fn) {
  const previous = globalThis.fetch;
  globalThis.fetch = impl;
  try {
    return await fn();
  } finally {
    globalThis.fetch = previous;
  }
}

test('google-auth status needs the site sign-in', async () => {
  const env = makeEnv();
  const anonymous = new Request(`${origin}/api/google-auth`);
  assert.equal((await googleAuthGet({ request: anonymous, env })).status, 401);
  const stranger = await authedRequest('/api/google-auth', { user: 'Mallory' });
  // issueSession only signs Alex/Chloe, so a stranger token is invalid.
  assert.equal(await getGalleryUser(stranger, { GALLERY_SESSION_SECRET: sessionSecret }), null);
});

test('google-auth status reports not configured without the client secret', async () => {
  const env = makeEnv({ GOOGLE_OAUTH_CLIENT_SECRET: '' });
  assert.equal(serverAuthConfigured(env), false);
  const request = await authedRequest('/api/google-auth');
  const response = await googleAuthGet({ request, env });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, serverConfigured: false, connected: false, youtubeUpload: false });
});

test('google-auth status reports connected once a token is stored', async () => {
  const env = makeEnv();
  const request = await authedRequest('/api/google-auth');
  assert.deepEqual(await (await googleAuthGet({ request, env })).json(), { ok: true, serverConfigured: true, connected: false, youtubeUpload: false });

  const { fetchImpl } = googleStub(() => tokenOk());
  await withFetch(fetchImpl, async () => {
    const { response } = await postAction(env, 'exchange', { code: '4/valid-test-code' });
    assert.equal(response.status, 200);
  });
  // The server connection is Photos-only, so a fresh connection never
  // reports youtubeUpload — video uploads use their own browser token.
  assert.deepEqual(await (await googleAuthGet({ request, env })).json(), { ok: true, serverConfigured: true, connected: true, youtubeUpload: false });
});

test('google-auth status reports youtubeUpload false for a Photos-only connection', async () => {
  // The server connection is Photos-only, so youtubeUpload is false
  // for every stored connection.
  const env = makeEnv();
  const encrypted = await encryptRefreshToken(sessionSecret, 'test-refresh-token');
  env.WHITEBOARD_DB.tableExists = true;
  env.WHITEBOARD_DB.row = { refresh_token: encrypted, scope: photosScopes, updated_at: new Date().toISOString() };
  const request = await authedRequest('/api/google-auth');
  assert.deepEqual(await (await googleAuthGet({ request, env })).json(), { ok: true, serverConfigured: true, connected: true, youtubeUpload: false });
});

test('exchange stores the refresh token encrypted, never in plain text', async () => {
  const env = makeEnv();
  const { calls, fetchImpl } = googleStub(() => tokenOk({ refreshToken: 'test-refresh-token' }));
  const result = await withFetch(fetchImpl, async () => postAction(env, 'exchange', { code: '4/valid-test-code' }));
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.body, { ok: true, connected: true });
  // The response never carries any token.
  assert.equal('refresh_token' in result.body, false);
  assert.equal('access_token' in result.body, false);

  // The code exchange used the authorization-code grant with the popup
  // redirect URI and the server's client secret.
  assert.equal(calls.length, 1);
  assert.equal(calls[0].params.grant_type, 'authorization_code');
  assert.equal(calls[0].params.redirect_uri, 'postmessage');
  assert.equal(calls[0].params.client_secret, clientSecret);
  assert.equal(calls[0].params.code, '4/valid-test-code');

  // The stored value is ciphertext, not the refresh token — and it
  // decrypts back to the real token with the right secret.
  const stored = await getStoredGoogleAuth(env.WHITEBOARD_DB);
  assert.ok(stored);
  assert.notEqual(stored.refreshToken, 'test-refresh-token');
  assert.equal(await decryptRefreshToken(sessionSecret, stored.refreshToken), 'test-refresh-token');
  assert.equal(stored.scope, scopes);
});

test('exchange rejects bad codes and stores nothing', async () => {
  for (const code of ['', 'x'.repeat(501), 'has spaces', 'bad!chars', 42, null]) {
    const env = makeEnv();
    const { response } = await postAction(env, 'exchange', { code });
    assert.equal(response.status, 400);
    assert.equal(await getStoredGoogleAuth(env.WHITEBOARD_DB), null);
  }
});

test('exchange rejects unauthenticated and cross-origin requests', async () => {
  const env = makeEnv();
  const anonymous = new Request(`${origin}/api/google-auth`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ action: 'exchange', code: '4/valid-test-code' })
  });
  assert.equal((await googleAuthPost({ request: anonymous, env })).status, 401);

  const token = await issueSession('Alex', sessionSecret);
  const crossOrigin = new Request(`${origin}/api/google-auth`, {
    method: 'POST',
    headers: { cookie: `gallery_session=${token}`, 'content-type': 'application/json', origin: 'https://evil.example' },
    body: JSON.stringify({ action: 'exchange', code: '4/valid-test-code' })
  });
  assert.equal((await googleAuthPost({ request: crossOrigin, env })).status, 403);
});

test('exchange surfaces Google errors without storing anything', async () => {
  const env = makeEnv();
  const { fetchImpl } = googleStub(() => googleErrorResponse('invalid_grant', 'Bad Request'));
  const result = await withFetch(fetchImpl, async () => postAction(env, 'exchange', { code: '4/expired-code' }));
  assert.equal(result.response.status, 400);
  assert.match(result.body.error, /expired before it finished/);
  assert.equal(await getStoredGoogleAuth(env.WHITEBOARD_DB), null);
});

test('exchange without a refresh token keeps the stored one, or fails cleanly', async () => {
  // Google returns no refresh token and nothing is stored: no lasting
  // connection exists, so the exchange fails with a clear message.
  const env = makeEnv();
  const noRefresh = googleStub(() => new Response(JSON.stringify({
    access_token: 'ya29.test-access-token', expires_in: 3600, scope: scopes, token_type: 'Bearer'
  }), { status: 200 }));
  const first = await withFetch(noRefresh.fetchImpl, async () => postAction(env, 'exchange', { code: '4/valid-test-code' }));
  assert.equal(first.response.status, 400);
  assert.match(first.body.error, /lasting connection/);
  assert.equal(await getStoredGoogleAuth(env.WHITEBOARD_DB), null);

  // The same exchange with a token already stored keeps the old one.
  const withToken = googleStub(() => tokenOk({ refreshToken: 'first-refresh-token' }));
  await withFetch(withToken.fetchImpl, async () => postAction(env, 'exchange', { code: '4/valid-test-code' }));
  const second = await withFetch(noRefresh.fetchImpl, async () => postAction(env, 'exchange', { code: '4/valid-test-code' }));
  assert.equal(second.response.status, 200);
  const stored = await getStoredGoogleAuth(env.WHITEBOARD_DB);
  assert.equal(await decryptRefreshToken(sessionSecret, stored.refreshToken), 'first-refresh-token');
});

test('exchange rejects a grant that misses a Photos scope', async () => {
  const env = makeEnv();
  const narrow = googleStub(() => tokenOk({ scope: 'https://www.googleapis.com/auth/photoslibrary.appendonly' }));
  const result = await withFetch(narrow.fetchImpl, async () => postAction(env, 'exchange', { code: '4/valid-test-code' }));
  assert.equal(result.response.status, 400);
  assert.match(result.body.error, /did not grant photo access/);
  assert.equal(await getStoredGoogleAuth(env.WHITEBOARD_DB), null);
});

test('exchange accepts a Photos-only grant', async () => {
  // The server connection is Photos-only by design (the consent screen
  // lists only the Photos scopes), so a grant of exactly those scopes
  // is a complete connection — it must be stored, not rejected.
  const env = makeEnv();
  const photosOnly = googleStub(() => tokenOk({ scope: photosScopes }));
  const result = await withFetch(photosOnly.fetchImpl, async () => postAction(env, 'exchange', { code: '4/valid-test-code' }));
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.body, { ok: true, connected: true });
  const stored = await getStoredGoogleAuth(env.WHITEBOARD_DB);
  assert.ok(stored);
  assert.equal(stored.scope, photosScopes);
});

test('exchange reports 503 when server auth is not configured', async () => {
  const env = makeEnv({ WHITEBOARD_DB: undefined });
  const { fetchImpl } = googleStub(() => tokenOk());
  const result = await withFetch(fetchImpl, async () => postAction(env, 'exchange', { code: '4/valid-test-code' }));
  assert.equal(result.response.status, 503);
});

test('token mint returns a fresh access token and never the refresh token', async () => {
  const env = makeEnv();
  const exchange = googleStub(() => tokenOk({ refreshToken: 'test-refresh-token' }));
  await withFetch(exchange.fetchImpl, async () => postAction(env, 'exchange', { code: '4/valid-test-code' }));

  const { calls, fetchImpl } = googleStub(() => new Response(JSON.stringify({
    access_token: 'ya29.minted-token', expires_in: 3600, scope: scopes, token_type: 'Bearer'
  }), { status: 200 }));
  const result = await withFetch(fetchImpl, async () => postAction(env, 'token'));
  assert.equal(result.response.status, 200);
  assert.equal(result.body.access_token, 'ya29.minted-token');
  assert.equal(result.body.expires_in, 3600);
  assert.equal('refresh_token' in result.body, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].params.grant_type, 'refresh_token');
  assert.equal(calls[0].params.refresh_token, 'test-refresh-token');
  assert.equal(calls[0].params.client_secret, clientSecret);
});

test('token mint with nothing stored reports not connected', async () => {
  const env = makeEnv();
  const { response, body } = await postAction(env, 'token');
  assert.equal(response.status, 409);
  assert.equal(body.connected, false);
});

test('token mint with a revoked refresh token forgets it and asks to reconnect', async () => {
  const env = makeEnv();
  const exchange = googleStub(() => tokenOk({ refreshToken: 'test-refresh-token' }));
  await withFetch(exchange.fetchImpl, async () => postAction(env, 'exchange', { code: '4/valid-test-code' }));
  assert.ok(await getStoredGoogleAuth(env.WHITEBOARD_DB));

  const revoked = googleStub(() => googleErrorResponse('invalid_grant', 'Token has been expired or revoked.'));
  const result = await withFetch(revoked.fetchImpl, async () => postAction(env, 'token'));
  assert.equal(result.response.status, 401);
  assert.equal(result.body.connected, false);
  assert.match(result.body.error, /needs reconnecting/);
  assert.equal(await getStoredGoogleAuth(env.WHITEBOARD_DB), null);
});

test('token mint needs the site sign-in', async () => {
  const env = makeEnv();
  const anonymous = new Request(`${origin}/api/google-auth`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ action: 'token' })
  });
  assert.equal((await googleAuthPost({ request: anonymous, env })).status, 401);
});

test('disconnect revokes at Google and deletes the stored connection', async () => {
  const env = makeEnv();
  const exchange = googleStub(() => tokenOk({ refreshToken: 'test-refresh-token' }));
  await withFetch(exchange.fetchImpl, async () => postAction(env, 'exchange', { code: '4/valid-test-code' }));
  assert.ok(await getStoredGoogleAuth(env.WHITEBOARD_DB));

  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), body: String(init?.body || '') });
    return new Response(JSON.stringify({}), { status: 200 });
  };
  const result = await withFetch(fetchImpl, async () => postAction(env, 'disconnect'));
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.body, { ok: true, connected: false });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /oauth2\.googleapis\.com\/revoke/);
  assert.match(calls[0].body, /test-refresh-token/);
  assert.equal(await getStoredGoogleAuth(env.WHITEBOARD_DB), null);
});

test('disconnect with nothing stored still succeeds', async () => {
  const env = makeEnv();
  const { response, body } = await postAction(env, 'disconnect');
  assert.equal(response.status, 200);
  assert.deepEqual(body, { ok: true, connected: false });
});

test('refresh token encryption round-trips and rejects the wrong secret', async () => {
  const encrypted = await encryptRefreshToken(sessionSecret, 'test-refresh-token');
  assert.notEqual(encrypted, 'test-refresh-token');
  assert.equal(await decryptRefreshToken(sessionSecret, encrypted), 'test-refresh-token');
  assert.equal(await decryptRefreshToken('a-different-secret', encrypted), null);
  assert.equal(await decryptRefreshToken(sessionSecret, 'not-encrypted-at-all'), null);
  assert.equal(await decryptRefreshToken(sessionSecret, `${encrypted.slice(0, -4)}XXXX`), null);
});

test('exchange and refresh helpers call Google with the right shape', async () => {
  const exchangeCalls = [];
  const exchangeFetch = async (url, init) => {
    exchangeCalls.push({ url: String(url), body: Object.fromEntries(new URLSearchParams(init?.body || '').entries()) });
    return tokenOk();
  };
  const exchanged = await exchangeAuthCode({ code: '4/abc', clientId, clientSecret, fetchImpl: exchangeFetch });
  assert.equal(exchanged.access_token, 'ya29.test-access-token');
  assert.equal(exchangeCalls[0].body.grant_type, 'authorization_code');
  assert.equal(exchangeCalls[0].body.redirect_uri, 'postmessage');

  const refreshCalls = [];
  const refreshFetch = async (url, init) => {
    refreshCalls.push({ url: String(url), body: Object.fromEntries(new URLSearchParams(init?.body || '').entries()) });
    return new Response(JSON.stringify({ access_token: 'ya29.new', expires_in: 1800, scope: scopes }), { status: 200 });
  };
  const refreshed = await refreshAccessToken({ refreshToken: 'rt', clientId, clientSecret, fetchImpl: refreshFetch });
  assert.equal(refreshed.access_token, 'ya29.new');
  assert.equal(refreshCalls[0].body.grant_type, 'refresh_token');
  assert.equal(refreshCalls[0].body.refresh_token, 'rt');
});

test('unknown google-auth actions are rejected', async () => {
  const env = makeEnv();
  const { response } = await postAction(env, 'explode');
  assert.equal(response.status, 400);
});
