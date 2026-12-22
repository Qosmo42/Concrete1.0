import assert from 'node:assert/strict';

// Browser-only synthetic contract fixtures. Production modules always use the real /api.
export const ids = {
    program: '11111111-1111-4111-8111-111111111111', membership: '22222222-2222-4222-8222-222222222222',
    assignment: '33333333-3333-4333-8333-333333333333', mission: '44444444-4444-4444-8444-444444444444',
    submission: '55555555-5555-4555-8555-555555555555', agreement: '66666666-6666-4666-8666-666666666666',
    entry: '77777777-7777-4777-8777-777777777777', user: '139b915c-9c40-4233-b09d-a127b8938fb1',
};
export function phaseOneFixture() {
    const program = { id: ids.program, name: 'Synthetic program', duration_days: 90, timezone: 'Asia/Jakarta', status: 'active' };
    const membership = { id: ids.membership, program_id: ids.program, program, user_id: ids.user, user: { id: ids.user, name: 'Synthetic test account' }, status: 'active', start_date: '2026-11-01', end_date: '2027-01-29' };
    const policies = ['program_terms', 'progress_data'].map((type) => ({ type, version: 'v1', url: 'https://example.test/policy', accepted: true }));
    const mission = { id: ids.mission, program_id: ids.program, title: 'Synthetic mission', type: 'instagram_story', brief: 'Synthetic brief', publish_at: '2026-12-02 01:00:00', assignment_end_at: '2026-12-31 10:00:00', mission_duration_days: 1, deadline_at: '2027-01-01 10:00:00', recipient_count: 1, submitted_count: 0, point_value: 50, status: 'published', evidence: { mode: 'link', late_submission_allowed: false, late_revision_allowed: true } };
    const assignment = { ...mission, id: ids.assignment, mission_id: ids.mission, program_member_id: ids.membership, status: 'to_do', due_at: '2027-01-01 10:00:00', overdue: false, submissions: [] };
    let checked = false, activated = false, grant = false, agreementsAccepted = false;
    let weights = [{ id: ids.entry, measured_on: '2026-12-01', weight_kg: 60 }, { id: ids.agreement, measured_on: '2026-11-30', weight_kg: 61 }];
    let activities = [], photos = [], privacy = [];
    let profile = { id: ids.user, name: membership.user.name, email: 'member@example.test', phone: '+628000000000', gender: 'male', display_name: 'Synthetic public name', instagram_handle: '', tiktok_handle: '' };
    const collection = (data, page = 1) => ({ data, current_page: Number(page), next_page_url: null, prev_page_url: null });
    const agreements = () => [{ id: ids.agreement, document_version: 'v1', status: agreementsAccepted ? 'accepted' : 'pending', sha256: '0'.repeat(64) }];
    const state = { pagination: false, lastMissionPage: null, failMemberHome: 0, failWeight: 0, failAdjustment: false, adjustmentKeys: [] };
    return { ids, assignment, membership, policies, state, get checked() { return checked; }, get activated() { return activated; },
        async handle(req, url, reply) {
            const path = url.pathname.replace(/^\/api/, '');
            let text = '';
            if (!['GET', 'HEAD'].includes(req.method)) for await (const chunk of req) text += chunk;
            const multipart = req.headers['content-type']?.startsWith('multipart/');
            const data = text && !multipart ? JSON.parse(text) : {};
            const respond = (value, code = 200) => { reply(code, value); return true; };
            if (path === '/activation/session') { assert.match(data.invitation_token, /^[a-f0-9]{64}$/); grant = true; return respond({ data: { purpose: 'activation', expires_in: 900 } }); }
            if (path.startsWith('/activation/') && !grant) return respond({}, 403);
            if (path === '/activation/policies') return respond({ data: Object.fromEntries(policies.map((policy) => [policy.type, { version: policy.version, url: policy.url }])) });
            if (path === '/activation/agreements') return respond({ data: agreements().map((agreement) => ({ ...agreement, status: 'pending' })) });
            if (path === '/activation/completion') { assert.equal(data.consents.program_terms, 'v1'); assert.equal(data.agreements[ids.agreement], 'v1'); assert.ok(!('invitation_token' in data)); activated = true; grant = false; return respond(null, 204); }
            if (path === '/member/consents') return respond({ data: policies });
            if (path.startsWith('/member/consents/')) { const policy = policies.find((policy) => path.endsWith(policy.type)); policy.accepted = req.method !== 'DELETE'; return respond(null, 204); }
            if (path === '/member/profile') { if (req.method === 'PATCH') { assert.ok(!('initial_weight_kg' in data || 'initial_height_cm' in data)); profile = { ...profile, ...data }; } return respond({ data: profile }); }
            if (path.endsWith('/notifications')) return respond(collection([]));
            if (path === '/member/programs') return respond(collection([membership]));
            if (path === '/registration/context') return respond({ data: { program: program.name, start_date: '2026-11-01', end_date: '2027-01-29', policies: Object.fromEntries(policies.slice(0, 2).map((policy) => [policy.type, { version: policy.version, url: policy.url }])) } });
            if (path === '/admin/programs') { if (req.method === 'POST') return respond({ data: { ...program, ...data } }, 201); return respond(collection(state.multiplePrograms ? [program, { ...program, id: ids.mission, name: 'Second synthetic program' }] : [program])); }
            if (path === `/admin/programs/${ids.program}/dashboard`) return respond({ data: {
                today: '2026-12-02', timezone: program.timezone, active_kols: 1, pending_submissions: 0, checkins_today: 0, missions_due: 0,
                checkin_trend: Array.from({ length: 7 }, (_, index) => ({ date: `2026-11-${24 + index}`, checkins: 0 })), due_missions: [], review_queue: [],
            } });
            if (/^\/admin\/programs\/[^/]+$/.test(path) && req.method === 'PATCH') return respond({ data: { ...program, ...data } });
            if (path === '/admin/kol-accounts') return respond(collection([{ id: ids.user, name: membership.user.name, status: 'active' }]));
            if (path.endsWith('/initial-measurements')) return respond({ data: { initial_weight_kg: null, initial_height_cm: null } });
            if (path === '/admin/program-members') {
                if (req.method === 'POST') { assert.equal(data.program_id, ids.program); return respond({ data: { ...membership, status: 'invited' } }, 201); }
                if (state.failAdminMembers) return respond({}, state.failAdminMembers);
                const page = Number(url.searchParams.get('page') ?? 1);
                return respond({ ...collection(state.emptyAdminMembers ? [] : [membership], page), per_page: 25,
                    next_page_url: state.adminPagination && page === 1 ? '/api/admin/program-members?page=2' : null,
                    prev_page_url: state.adminPagination && page === 2 ? '/api/admin/program-members?page=1' : null });
            }
            if (/^\/admin\/member-accounts\//.test(path)) { assert.ok(data.name && data.reason); return respond({ data: { id: ids.user, name: data.name } }); }
            if (/^\/admin\/program-members\/[^/]+$/.test(path) && req.method === 'PATCH') { assert.ok(data.start_date && data.end_date && data.reason); return respond({ data: { ...membership, ...data } }); }
            if (/\/home$/.test(path)) { if (state.failMemberHome) return respond({}, state.failMemberHome); const dates = state.home?.checkin_dates ?? (checked ? ['2026-12-02', '2026-12-01'] : ['2026-12-01']); return respond({ data: { ...membership, timezone: program.timezone, today: '2026-12-02', day: 32, streak: checked ? 2 : 1, checkin_dates: dates, checkin_progress: { completed: dates.length, total: 90, percentage: Math.round(dates.length / 90 * 1000) / 10 }, wallet_balance: checked ? 70 : 60, mission_reminders: [assignment], ...state.home } }); }
            if (/\/checkins$/.test(path)) { if (req.method === 'POST') { checked = true; return respond({ data: { id: ids.entry, checkin_date: '2026-12-02' } }, 201); } return respond(collection([{ id: ids.entry, checkin_date: '2026-12-02', checked_in_at: '2026-12-02 01:00:00', source: 'member' }])); }
            if (/\/wallet$/.test(path)) return respond({ balance: 60, transactions: collection([{ id: ids.entry, event_type: 'daily_checkin', points_delta: 10, ranking_eligible: true, created_at: '2026-12-02 01:00:00' }]) });
            if (/\/leaderboard$/.test(path)) return respond({ data: [{ rank: 1, display_name: profile.name, points: 10 }], period: 'lifecycle', starts_on: membership.start_date, ends_on: membership.end_date });
            if (/\/participation$/.test(path)) return respond(collection([{ ...membership, checkins: 1, submitted_missions: 0, approved_missions: 0, point_balance: 60 }]));
            if (/\/agreements$/.test(path)) { if (req.method === 'POST') { assert.ok(multipart); return respond({ data: agreements()[0] }, 201); } return respond(collection(agreements())); }
            if (/\/acceptance$/.test(path)) { assert.equal(data.accepted, true); assert.equal(data.document_version, 'v1'); agreementsAccepted = true; return respond(null, 204); }
            if (/\/weights(?:\/[^/]+)?$/.test(path)) {
                if (state.failWeight && req.method === 'POST') return respond({ errors: { weight_kg: ['Synthetic weight validation.'] } }, state.failWeight);
                if (req.method === 'POST') weights.unshift({ id: ids.submission, ...data });
                if (req.method === 'PATCH') weights[0] = { ...weights[0], ...data };
                if (req.method === 'DELETE') weights.shift();
                return respond(req.method === 'GET' ? collection(weights) : req.method === 'POST' ? { data: weights[0] } : null, req.method === 'GET' ? 200 : req.method === 'POST' ? 201 : 204);
            }
            if (/\/(activities|photos)$/.test(path)) {
                const isPhoto = path.endsWith('/photos');
                if (req.method === 'POST') { if (isPhoto) { assert.ok(multipart); photos.push({ id: ids.entry, captured_on: '2026-12-02', angle: 'front', download_url: `/api/member/programs/${ids.membership}/photos/${ids.entry}/download?signature=fixture` }); } else activities.push({ id: ids.entry, ...data }); }
                const entries = isPhoto ? photos : activities;
                return respond(req.method === 'GET' ? collection(entries) : { data: entries.at(-1) }, req.method === 'POST' ? 201 : 200);
            }
            if (/\/(activities|photos)\/[^/]+$/.test(path)) return respond(null, 204);
            if (path === '/admin/missions') { if (req.method === 'POST') { assert.equal(data.program_id, ids.program); assert.equal(typeof data.evidence.late_submission_allowed, 'boolean'); return respond({ data: { ...mission, ...data } }, 201); } return respond(collection([mission])); }
            if (/\/missions\/[^/]+$/.test(path)) return respond({ data: { ...mission, ...data } });
            if (/\/missions\/[^/]+\/assignments$/.test(path)) return respond(collection([{ id: ids.assignment, program_member_id: ids.membership, name: membership.user.name, status: assignment.status, assigned_at: '2026-12-02 01:00:00', due_at: assignment.due_at }]));
            if (path === '/admin/mission-submissions') return respond(collection(assignment.status === 'submitted' ? [assignment] : []));
            if (/\/mission-assignments$/.test(path)) { state.lastMissionPage = url.searchParams.get('page'); return respond(state.pagination ? state.lastMissionPage === '2' ? { ...collection([], 2), prev_page_url: '/api/member/mission-assignments?page=1' } : { ...collection([assignment]), next_page_url: 'https://untrusted.test/api/member/mission-assignments?page=2' } : collection([assignment])); }
            if (/\/mission-assignments\/[^/]+$/.test(path)) return respond({ data: assignment });
            if (/\/mission-assignments\/[^/]+\/submissions$/.test(path)) {
                assert.ok(multipart && text.includes('https://example.test/evidence'));
                assignment.status = 'submitted'; assignment.submissions.unshift({ id: ids.submission, version: assignment.submissions.length + 1, content_url: 'https://example.test/evidence', status: 'submitted', submitted_at: '2026-12-02 01:00:00', reviews: [], assets: [] });
                return respond({ data: assignment.submissions[0] }, 201);
            }
            if (/\/review$/.test(path)) { assert.ok(data.comment); assignment.status = data.decision; assignment.submissions[0].status = data.decision; assignment.submissions[0].reviews.push({ ...data, reviewed_at: '2026-12-02 01:00:00' }); return respond(null, 204); }
            if (/\/cancellation$/.test(path)) { assert.ok(data.reason); assignment.status = 'cancelled'; return respond(null, 204); }
            if (path === '/admin/point-rules') { if (req.method === 'POST') { assert.match(data.idempotency_key, /^[a-z0-9_-]+$/); return respond({ data: { id: ids.entry } }, 201); } return respond(collection([{ id: ids.entry, event_type: 'daily_checkin', points: 10, ranking_eligible: true, is_active: true, effective_from: '2026-11-01 00:00:00', effective_until: null }])); }
            if (/\/point-rules\//.test(path) || /\/(point-adjustments|reversal)$/.test(path)) { assert.ok(data.reason); if (path.endsWith('/point-adjustments')) { state.adjustmentKeys.push(data.idempotency_key); if (state.failAdjustment) { state.failAdjustment = false; return respond({}, 503); } } return respond(req.method === 'DELETE' ? null : { data: { id: ids.entry } }, req.method === 'DELETE' ? 204 : 200); }
            if (/\/privacy-requests$/.test(path)) { if (req.method === 'POST') { assert.match(data.idempotency_key, /^[a-z0-9_-]+$/); privacy.unshift({ id: ids.entry, type: data.type, status: data.type === 'export' ? 'completed' : 'pending', created_at: '2026-12-02 01:00:00' }); } return respond(req.method === 'POST' ? { data: privacy[0] } : collection(privacy), req.method === 'POST' ? 201 : 200); }
            if (/\/invitations$/.test(path)) return respond(req.method === 'DELETE' ? null : { data: { id: ids.entry, status: 'pending_manual_delivery', expires_at: '2026-12-03T00:00:00Z', invitation_url: 'http://fixture.test/activation#invitation_token=' + 'a'.repeat(64) } }, req.method === 'DELETE' ? 204 : 201);
            if (/\/(approval|activation|transitions)$/.test(path)) { assert.ok(data.reason); if (state.failTransition && path.endsWith('/transitions')) return respond({}, state.failTransition); membership.status = path.endsWith('/approval') ? 'approved' : data.status ?? 'active'; return respond(null, 204); }
            return false;
        },
    };
}
