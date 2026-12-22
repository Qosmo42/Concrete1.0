import test from 'node:test';
import assert from 'node:assert/strict';
import { adminBackTarget } from '../../resources/js/components/admin-back.js';
import { adminRoutes, resolveRoute } from '../../resources/js/routing/routes.js';

test('Reports has one navigation entry and redirects legacy Participation details with filters intact', () => {
    assert.equal(adminRoutes.filter(route => route.title === 'Reports').length, 1);
    assert.equal(adminRoutes.some(route => route.path === '/admin/participation'), false);
    assert.deepEqual(resolveRoute('/admin/participation?page=2&status=deleted&range=30', { status: 'loading' }),
        { redirect: '/admin/reports?page=2&status=deleted&range=30' });
});

test('Admin back destinations retain list filters and remove detail parameters without changing input', () => {
    const cases = [
        ['/admin/members', 'member=kol&page=3&kol_status=active&checkin_page=2',
            ['Kembali ke daftar KOL', '/admin/members', { page: '3', kol_status: 'active' }]],
        ['/admin/reports', 'member=kol&page=2&q=Nama&status=suspended&history_page=4&range=30',
            ['Kembali ke Reports', '/admin/reports', { page: '2', q: 'Nama', status: 'suspended', range: '30', view: 'participation' }]],
        ['/admin/missions', 'mission=misi&program=program&page=4&mission_status=published&assignment_page=2',
            ['Kembali ke daftar misi', '/admin/missions', { program: 'program', page: '4', mission_status: 'published' }]],
        ['/admin/submissions', 'assignment=misi&status=submitted&page=2&type=tiktok&history_page=3',
            ['Kembali ke antrean', '/admin/submissions', { status: 'submitted', page: '2', type: 'tiktok' }]],
        ['/admin/points', 'view=rules&rule=aturan&rule_page=3&program=program',
            ['Kembali ke Aturan Poin', '/admin/points', { rule_page: '3', program: 'program', view: 'rules' }]],
        ['/admin/points', 'view=rules&rule_page=3&program=program&member=kol',
            ['Kembali ke Points & Leaderboard', '/admin/points', { program: 'program', member: 'kol' }]],
        ['/admin/points', 'member=kol&page=2&q=Nama&ledger_page=4',
            ['Kembali ke Points & Leaderboard', '/admin/points', { page: '2', q: 'Nama' }]],
        ['/admin/profile', 'program=program', ['Kembali ke Dashboard', '/admin/dashboard', { program: 'program' }]],
    ];
    for (const [path, query, expected] of cases) {
        const params = new URLSearchParams(query);
        assert.deepEqual(adminBackTarget(path, params), expected);
        assert.equal(params.toString(), query);
    }
    for (const path of ['/member/missions', '/member/profile/edit', '/admin/dashboard', '/admin/members']) {
        assert.equal(adminBackTarget(path, new URLSearchParams()), null);
    }
});
