import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiClient } from '../../resources/js/api/client.js';
import { jakartaDate, trackerInputAllowed } from '../../resources/js/components/program-time.js';
import { trackerRecords, filterTrackerRecords, programDayLabel } from '../../resources/js/components/tracker-history.js';
import { checkinState } from '../../resources/js/components/checkin-calendar.js';

test('server clock uses HTTP Date and WIB changes at 17:00 UTC', async () => {
    const api = createApiClient({ fetch: async () => new Response('{}', { headers: { Date: 'Thu, 31 Dec 2026 16:59:59 GMT' } }) });
    assert.equal(api.serverNow(), null);
    await api.request('/member/profile');
    assert.equal(jakartaDate(api.serverNow()), '2026-12-31');
    assert.equal(jakartaDate(new Date('2026-12-31T17:00:00Z')), '2027-01-01');
});

test('daily tracker input follows active backend days 1 through 90', () => {
    for (const day of [1, 90]) assert.equal(trackerInputAllowed({ status: 'active', day }), true);
    for (const day of [null, 0, 91]) assert.equal(trackerInputAllowed({ status: 'active', day }), false);
    assert.equal(trackerInputAllowed({ status: 'completed', day: 90 }), false);
});

test('all API pages retain their source page for editing after client pagination', async () => {
    const calls = [];
    const api = { request: async path => {
        calls.push(path);
        return path.endsWith('page=1') ? { data: [{ id: 'first' }], next_page_url: '/api/weights?page=2' } : { data: [{ id: 'second' }], next_page_url: null };
    } };
    const entries = await trackerRecords(api, '/weights');
    assert.deepEqual(calls, ['/weights?page=1', '/weights?page=2']);
    assert.deepEqual(entries.map(entry => entry.source_page), [1, 2]);
});

test('history filters include seven calendar days across years and sort newest first', () => {
    const entries = ['2026-12-24', '2027-01-01', '2026-12-26', '2026-12-25'].map(measured_on => ({ measured_on }));
    const dates = params => filterTrackerRecords(entries, 'measured_on', '2027-01-01', new URLSearchParams(params)).map(entry => entry.measured_on);
    assert.deepEqual(dates(''), ['2027-01-01', '2026-12-26']);
    assert.equal(dates('filter=30').length, 4);
    assert.equal(dates('filter=all').length, 4);
    assert.deepEqual(dates('filter=custom&from=2026-12-25&to=2026-12-26'), ['2026-12-26', '2026-12-25']);
    assert.equal(programDayLabel('2027-01-01', '2026-12-01'), 'Day 32');
});

test('future dates never appear missed; historical check-ins stay read-only state data', () => {
    const data = { start_date: '2026-12-01', end_date: '2027-02-28', today: '2027-01-01', checkin_dates: ['2026-12-31'] };
    assert.equal(checkinState(data, '2026-12-31')[0], 'checked');
    assert.equal(checkinState(data, '2026-12-30')[0], 'missed');
    assert.equal(checkinState(data, '2027-01-01')[0], 'pending');
    assert.equal(checkinState(data, '2027-01-02')[0], 'upcoming');
    assert.equal(checkinState(data, '2027-03-01')[0], 'outside');
});
