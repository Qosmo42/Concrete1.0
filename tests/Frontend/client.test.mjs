import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiClient, ApiError, xsrfToken } from '../../resources/js/api/client.js';

const json = (data, status = 200, headers) => new Response(JSON.stringify(data), { status, headers });
function fixture(responses) {
    const calls = [];
    let cookie = 'XSRF-TOKEN=first%3D';
    const api = createApiClient({ cookie: () => cookie, fetch: async (path, options) => {
        calls.push({ path, ...options });
        assert.ok(responses.length, `Unexpected request: ${path}`);
        const next = responses.shift();
        return typeof next === 'function' ? next(() => { cookie = 'XSRF-TOKEN=rotated%2B%3D'; }) : next;
    } });
    return { api, calls };
}

test('multipart upload reports real progress and preserves CSRF, credentials, validation and cancellation', async () => {
    const originalXhr = globalThis.XMLHttpRequest;
    const originalLocation = globalThis.location;
    const sent = [];
    class Upload {
        upload = {};
        headers = {};
        open(method, url) { this.method = method; this.responseURL = url; }
        setRequestHeader(name, value) { this.headers[name] = value; }
        getResponseHeader(name) { return name === 'Content-Type' ? 'application/json' : null; }
        send(body) { this.body = body; sent.push(this); }
        abort() { this.onabort(); }
        respond(status, body) { this.status = status; this.responseText = JSON.stringify(body); this.onload(); }
    }
    globalThis.XMLHttpRequest = Upload;
    globalThis.location = { origin: 'https://hai.test' };
    try {
        const { api } = fixture([new Response(null, { status: 204 }), new Response(null, { status: 204 }), new Response(null, { status: 204 })]);
        const body = new FormData();
        body.append('screenshot[]', new Blob(['proof'], { type: 'image/png' }));
        const progress = [];
        const request = api.request('/member/programs/fixture/mission-assignments/fixture/submissions', {
            method: 'POST', body, onUploadProgress: event => progress.push(event),
        });
        await new Promise(resolve => setImmediate(resolve));
        const xhr = sent[0];
        assert.equal(xhr.headers['X-XSRF-TOKEN'], 'first=');
        assert.equal(xhr.headers.Accept, 'application/json');
        assert.equal(xhr.headers['Content-Type'], undefined);
        assert.equal(xhr.withCredentials, true);
        assert.equal(xhr.body, body);
        xhr.upload.onprogress({ loaded: 25, total: 100, lengthComputable: true });
        xhr.respond(422, { errors: { 'screenshot.0': ['Invalid screenshot.'] } });
        await assert.rejects(request, error => error.status === 422 && error.errors['screenshot.0'][0] === 'Invalid screenshot.');
        assert.deepEqual(progress, [{ loaded: 25, total: 100 }]);
        const controller = new AbortController();
        const aborted = api.request('/member/upload', { method: 'POST', body, signal: controller.signal, onUploadProgress() {} });
        await new Promise(resolve => setImmediate(resolve));
        controller.abort();
        await assert.rejects(aborted, error => error.name === 'AbortError');
        const redirected = api.request('/member/upload', { method: 'POST', body, onUploadProgress() {} });
        await new Promise(resolve => setImmediate(resolve));
        sent[2].responseURL = 'https://other.test/redirect';
        sent[2].respond(200, {});
        await assert.rejects(redirected, error => error.status === 0);
    } finally {
        if (originalXhr === undefined) delete globalThis.XMLHttpRequest; else globalThis.XMLHttpRequest = originalXhr;
        if (originalLocation === undefined) delete globalThis.location; else globalThis.location = originalLocation;
    }
});

test('decodes XSRF cookie without corrupting plus signs; malformed and absent cookies fail closed', () => {
    assert.equal(xsrfToken('other=1; XSRF-TOKEN=abc%2B%3D; next=1'), 'abc+=');
    assert.equal(xsrfToken('XSRF-TOKEN=abc+def'), 'abc+def');
    assert.equal(xsrfToken('XSRF-TOKEN=%ZZ'), null);
    assert.equal(xsrfToken('other=1'), null);
});

test('same-origin read includes cookies, no cache, and expects JSON', async () => {
    const { api, calls } = fixture([json({ data: [] })]);
    assert.deepEqual(await api.request('/member/programs'), { data: [] });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].path, '/api/member/programs');
    assert.equal(calls[0].credentials, 'include');
    assert.equal(calls[0].cache, 'no-store');
    assert.equal(calls[0].redirect, 'error');
    assert.equal(calls[0].headers.Accept, 'application/json');
    assert.equal(calls[0].headers['X-XSRF-TOKEN'], undefined);
});

test('login fetches CSRF first, decodes header and refreshes rotated cookies afterward', async () => {
    const { api, calls } = fixture([
        new Response(null, { status: 204 }),
        (rotate) => { rotate(); return json({ data: { role: 'member' } }); },
        new Response(null, { status: 204 }),
        new Response(null, { status: 204 }),
        new Response(null, { status: 204 }),
    ]);
    await api.request('/login', { method: 'POST', body: { email: 'fixture@example.test', password: 'synthetic' } });
    assert.deepEqual(calls.slice(0, 3).map((call) => call.path), ['/api/csrf-cookie', '/api/login', '/api/csrf-cookie']);
    assert.equal(calls[1].headers['X-XSRF-TOKEN'], 'first=');
    assert.equal(calls[1].headers['Content-Type'], 'application/json');
    assert.equal(JSON.parse(calls[1].body).email, 'fixture@example.test');
    assert.equal(await api.request('/member/consents/progress_data', { method: 'DELETE' }), null);
    assert.equal(calls.at(-1).headers['X-XSRF-TOKEN'], 'rotated+=');
});

test('419 retries once with fresh CSRF and the same mutation payload', async () => {
    const { api, calls } = fixture([
        new Response(null, { status: 204 }), json({}, 419),
        (rotate) => { rotate(); return new Response(null, { status: 204 }); }, json({ data: true }),
    ]);
    await api.request('/member/profile', { method: 'PATCH', body: { name: 'Synthetic' } });
    assert.equal(calls[3].headers['X-XSRF-TOKEN'], 'rotated+=');
    assert.equal(calls[1].body, calls[3].body);
    const repeated = fixture([new Response(null, { status: 204 }), json({}, 419), new Response(null, { status: 204 }), json({}, 419)]);
    await assert.rejects(repeated.api.request('/member/profile', { method: 'PATCH' }), { status: 419 });
    assert.equal(repeated.calls.length, 4);
});

test('no mutation is sent when the CSRF cookie is absent', async () => {
    let calls = 0;
    const api = createApiClient({ cookie: () => '', fetch: async () => { calls++; return new Response(null, { status: 204 }); } });
    await assert.rejects(api.request('/login', { method: 'POST' }), { status: 419 });
    assert.equal(calls, 1);
});

test('422 preserves field errors; server internals never become a display message', async () => {
    const { api } = fixture([json({ message: 'SQL sentinel', errors: { email: ['Isian email tidak valid.'] } }, 422), json({ message: 'SQL sentinel', trace: 'internal' }, 500)]);
    await assert.rejects(api.request('/me'), (error) => error instanceof ApiError && error.errors.email[0] === 'Isian email tidak valid.' && !error.message.includes('sentinel'));
    await assert.rejects(api.request('/me'), (error) => error.status === 500 && !error.message.includes('sentinel'));
});

test('409 surfaces the server\'s own conflict reason; other statuses keep the generic phrase', async () => {
    const { api } = fixture([
        json({ message: 'Reward ini pernah diklaim dan tidak bisa dihapus permanen.' }, 409),
        json({}, 409),
        json({ message: 'Internal detail that must never leak.' }, 404),
    ]);
    await assert.rejects(api.request('/me'), (error) => error.status === 409
        && error.message === 'Reward ini pernah diklaim dan tidak bisa dihapus permanen.');
    await assert.rejects(api.request('/me'), (error) => error.status === 409
        && error.message === 'Data telah berubah atau tindakan sudah diproses. Muat ulang sebelum mencoba lagi.');
    await assert.rejects(api.request('/me'), (error) => error.status === 404 && error.message === 'Data tidak tersedia.');
});

test('401 notifies auth, 429 retains Retry-After and never retries', async () => {
    let expired = 0;
    const api = createApiClient({ fetch: async () => json({}, 401), onUnauthorized: () => expired++ });
    await assert.rejects(api.request('/me'), { status: 401 });
    assert.equal(expired, 1);
    const limited = fixture([json({}, 429, { 'Retry-After': '60' })]);
    await assert.rejects(limited.api.request('/me'), { status: 429, retryAfter: '60' });
    assert.equal(limited.calls.length, 1);
});

test('network and invalid JSON success cannot be mistaken for success', async () => {
    const api = createApiClient({ fetch: async () => { throw new TypeError('network'); } });
    await assert.rejects(api.request('/me'), { status: 0 });
    const invalid = fixture([new Response('<html>error</html>')]);
    await assert.rejects(invalid.api.request('/me'), { status: 502 });
});

test('multipart boundary belongs to the browser', async () => {
    const { api, calls } = fixture([new Response(null, { status: 204 }), json({ data: true }, 201)]);
    const body = new FormData();
    body.append('file', new Blob(['fixture']), 'fixture.txt');
    await api.request('/member/evidence', { method: 'POST', body });
    assert.equal(calls[1].body, body);
    assert.equal(calls[1].headers['Content-Type'], undefined);
});

test('refuses absolute URLs and traversal out of API', async () => {
    const api = createApiClient({ fetch: () => assert.fail('Must not fetch') });
    for (const path of ['https://other.test/me', '//other.test', '/../login', '/%2e%2e/login', '/foo\\bar']) {
        await assert.rejects(api.request(path), TypeError);
    }
});

test('post-login refresh failure marks the mutation as already committed', async () => {
    const { api } = fixture([new Response(null, { status: 204 }), json({ data: true }), json({}, 503)]);
    await assert.rejects(api.request('/login', { method: 'POST' }), { committed: true, status: 419 });
});

test('HEAD success has no JSON body, and encoded search parameters stay inside the API', async () => {
    const { api, calls } = fixture([new Response(null), json({ data: [] })]);
    assert.equal(await api.request('/me', { method: 'HEAD' }), null);
    await api.request('/member/programs?search=hello+world&email=fixture%40example.test');
    assert.equal(calls[1].path, '/api/member/programs?search=hello+world&email=fixture%40example.test');
});

test('assignment 201 without a body is successful and is never replayed', async () => {
    const { api, calls } = fixture([new Response(null, { status: 204 }), new Response(null, { status: 201 })]);
    assert.equal(await api.request('/admin/missions/fixture/assignments', { method: 'POST', body: { due_at: '2027-01-01T00:00:00+00:00' } }), null);
    assert.equal(calls.length, 2);
});
