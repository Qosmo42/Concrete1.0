import test from 'node:test';
import assert from 'node:assert/strict';
import { takeInvitation } from '../../resources/js/pages/activation.js';
import { safeUrl, date } from '../../resources/js/components/data.js';
import { resolveRoute } from '../../resources/js/routing/routes.js';
import { createApiClient } from '../../resources/js/api/client.js';

test('invitation is taken only from fragment, removed immediately, and never persisted', () => {
    const calls = [];
    const history = { replaceState: (...args) => calls.push(args) };
    const token = 'a'.repeat(64);
    assert.equal(takeInvitation({ pathname: '/activation/', hash: `#invitation_token=${token}` }, history), token);
    assert.deepEqual(calls[0], [null, '', '/activation/']);
    for (const value of ['', 'A'.repeat(64), 'a'.repeat(63), '../token']) assert.equal(takeInvitation({ pathname: '/activation', hash: `#invitation_token=${value}` }, history), '');
    assert.equal(takeInvitation({ pathname: '/activation', hash: '' }, history), null);
});

test('private downloads stay on the authenticated same-origin API and external content rejects executable schemes', () => {
    const settings = { apiOnly: true, origin: 'https://hai.test' };
    assert.equal(safeUrl('https://hai.test/api/member/file?signature=x', settings).pathname, '/api/member/file');
    for (const url of ['https://other.test/api/file', '/storage/file', 'javascript:alert(1)', 'data:text/html,hi', 'https://user:pass@hai.test/api/file']) assert.equal(safeUrl(url, settings), null);
    assert.equal(safeUrl('javascript:alert(1)', { origin: 'https://hai.test' }), null);
});

test('route query retains scoped navigation but rejects internal IDs and invalid pages', () => {
    const state = { status: 'authenticated', user: { role: 'member' } };
    const id = '11111111-1111-4111-8111-111111111111';
    const page = resolveRoute(`#/member/missions?membership=${id}&page=2`, state);
    assert.equal(page.params.get('membership'), id);
    assert.equal(page.params.get('page'), '2');
    for (const query of ['membership=1', 'assignment=invalid', 'page=0', 'page=-1', 'program_page=x']) assert.equal(resolveRoute(`#/member/home?${query}`, state).kind, 'not-found');
});

test('download uses shared transport and retains authorization errors instead of saving JSON as a file', async () => {
    let unauthorized = false;
    const api = createApiClient({ fetch: async () => new Response('private bytes', { headers: { 'Content-Type': 'application/pdf' } }) });
    const result = await api.request('/activation/agreements/file/download', { responseType: 'blob' });
    assert.equal(await result.text(), 'private bytes');
    const denied = createApiClient({ fetch: async () => new Response('{}', { status: 401 }), onUnauthorized: () => { unauthorized = true; } });
    await assert.rejects(denied.request('/member/file', { responseType: 'blob' }), { status: 401 });
    assert.equal(unauthorized, true);
});

test('business dates keep their calendar day and timestamps without offsets use UTC', () => {
    assert.equal(date('2026-12-02'), '2 Des 2026');
    assert.equal(date('2026-12-01 18:00:00', 'Asia/Jakarta', true), date('2026-12-02T01:00:00+07:00', 'Asia/Jakarta', true));
    assert.equal(date('not-a-date'), 'Tanggal tidak tersedia');
});
