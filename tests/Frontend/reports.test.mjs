import test from 'node:test';
import assert from 'node:assert/strict';
import { reportView } from '../../resources/js/pages/reports.js';

test('Reports defaults to analytics and preserves participation detail links', () => {
    for (const [query, expected] of [
        ['', 'analytics'], ['view=unknown', 'analytics'], ['view=analytics', 'analytics'],
        ['view=participation&page=2', 'participation'], ['member=kol', 'participation'],
        ['view=analytics&member=kol&history_page=2', 'participation'],
    ]) {
        const params = new URLSearchParams(query);
        assert.equal(reportView(params), expected);
        assert.equal(params.toString(), query);
    }
});
