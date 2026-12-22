import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthStore } from '../../resources/js/auth/store.js';
import { ApiError } from '../../resources/js/api/client.js';
import { resolveRoute, memberRoutes, adminRoutes } from '../../resources/js/routing/routes.js';

const user = { id: '139b915c-9c40-4233-b09d-a127b8938fb1', name: 'Synthetic fixture', email: 'fixture@example.test', role: 'member' };

test('rehydrates /me without persistent client credentials or unnecessary email state', async () => {
    const auth = createAuthStore({ request: async (path) => { assert.equal(path, '/me'); return { data: user }; } });
    assert.equal(auth.getState().status, 'loading');
    await auth.restore();
    assert.deepEqual(auth.getState().user, { id: user.id, name: user.name, role: 'member' });
});

test('401 is guest; 403, 503 and an unsupported role stay denied', async () => {
    for (const status of [401, 403, 503]) {
        const auth = createAuthStore({ request: async () => { throw new ApiError(status); } });
        await auth.restore();
        assert.equal(auth.getState().status, status === 401 ? 'guest' : 'error');
        assert.equal(auth.getState().user, null);
        if (status === 401) assert.equal(auth.getState().error, null);
    }
    const auth = createAuthStore({ request: async () => ({ data: { ...user, role: 'super_admin' } }) });
    await auth.restore();
    assert.equal(auth.getState().status, 'error');
    assert.equal(auth.getState().user, null);
});

test('stale /me cannot restore a user after expiry', async () => {
    let respond;
    const auth = createAuthStore({ request: () => new Promise((resolve) => { respond = resolve; }) });
    const pending = auth.restore();
    auth.expire();
    respond({ data: user });
    await pending;
    assert.equal(auth.getState().status, 'guest');
});

test('login and logout use only allowed credentials and documented endpoints', async () => {
    const calls = [];
    const auth = createAuthStore({ request: async (path, options) => { calls.push([path, options]); return { data: user }; } });
    await auth.login('fixture@example.test', 'synthetic');
    assert.equal(auth.getState().status, 'authenticated');
    assert.deepEqual(calls[0], ['/login', { method: 'POST', body: { email: 'fixture@example.test', password: 'synthetic' } }]);
    await auth.logout();
    assert.deepEqual(calls[1], ['/session', { method: 'DELETE' }]);
    assert.equal(auth.getState().user, null);
});

test('failed logout keeps user state; committed logout or 401 clears it', async () => {
    let error;
    const auth = createAuthStore({ request: async (path) => {
        if (path === '/session') throw error;
        return { data: user };
    } });
    await auth.restore();
    error = new ApiError(503);
    await assert.rejects(auth.logout(), { status: 503 });
    assert.equal(auth.getState().status, 'authenticated');
    error = new ApiError(419, { committed: true });
    await auth.logout();
    assert.equal(auth.getState().status, 'guest');
    await auth.restore();
    error = new ApiError(401);
    await auth.logout();
    assert.equal(auth.getState().status, 'guest');
});

test('committed login rechecks /me if the cookie refresh failed', async () => {
    const auth = createAuthStore({ request: async (path) => {
        if (path === '/login') throw new ApiError(419, { committed: true });
        assert.equal(path, '/me');
        return { data: user };
    } });
    await auth.login('fixture@example.test', 'synthetic');
    assert.equal(auth.getState().status, 'authenticated');
});

test('every Member and Admin route rejects guests and the opposite role', () => {
    for (const route of [...memberRoutes, ...adminRoutes]) {
        assert.deepEqual(resolveRoute(`#${route.path}`, { status: 'guest', user: null }), { redirect: '/login' });
        assert.equal(resolveRoute(`#${route.path}`, { status: 'authenticated', user: { role: route.role } }).kind, 'foundation');
        const opposite = route.role === 'member' ? 'operational_admin' : 'member';
        assert.equal(resolveRoute(`#${route.path}`, { status: 'authenticated', user: { role: opposite } }).kind, 'forbidden');
    }
});

test('root/login redirects by role; loading, failed session and unknown paths stay explicit', () => {
    assert.deepEqual(resolveRoute('', { status: 'guest', user: null }), { redirect: '/login' });
    assert.equal(resolveRoute('#/login', { status: 'guest', user: null }).kind, 'login');
    for (const [role, redirect] of [['member', '/member/home'], ['operational_admin', '/admin/dashboard']]) {
        assert.deepEqual(resolveRoute('#/login', { status: 'authenticated', user: { role } }), { redirect });
    }
    assert.equal(resolveRoute('#/member/home', { status: 'loading' }).kind, 'loading');
    assert.equal(resolveRoute('#/member/home', { status: 'error' }).kind, 'error');
    assert.equal(resolveRoute('#/does-not-exist', { status: 'guest' }).kind, 'not-found');
    assert.equal(resolveRoute('#//other.test', { status: 'guest' }).kind, 'not-found');
});
