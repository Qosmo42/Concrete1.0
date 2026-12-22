import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleWorld, mulberry32, SAMPLE_USER } from '../src/data/sample.js';
import { normalize } from '../src/data/normalize.js';
import { fromGraphQL, redact, fetchWorld } from '../src/data/github.js';
import { yearWindow } from '../src/dates.js';

test('sample data is deterministic for the same seed and day', () => {
  assert.deepEqual(sampleWorld(), sampleWorld());
  assert.deepEqual(sampleWorld({ seed: 'x', today: '2026-03-01' }), sampleWorld({ seed: 'x', today: '2026-03-01' }));
});

test('different seeds give different sample years', () => {
  const a = sampleWorld({ seed: 'a' }).days.map((d) => d.count).join();
  const b = sampleWorld({ seed: 'b' }).days.map((d) => d.count).join();
  assert.notEqual(a, b);
});

test('sample is labelled as sample and covers 52 Sunday-aligned weeks', () => {
  const w = sampleWorld();
  assert.equal(w.isSample, true);
  assert.equal(w.user, SAMPLE_USER);
  assert.equal(new Date(`${w.range.from}T00:00:00Z`).getUTCDay(), 0);
  assert.ok(w.days.length > 51 * 7 && w.days.length <= 52 * 7);
  assert.equal(w.days.at(-1).date, w.range.to);
});

test('mulberry32 is a stable sequence', () => {
  const r = mulberry32(1);
  const seq = [r(), r(), r()];
  const r2 = mulberry32(1);
  assert.deepEqual(seq, [r2(), r2(), r2()]);
  assert.ok(seq.every((x) => x >= 0 && x < 1));
});

test('yearWindow ends today and starts on a Sunday 51 weeks before this week', () => {
  assert.deepEqual(yearWindow('2026-12-20'), { from: '2025-12-28', to: '2026-12-20' }); // 2026-12-20 is a Sunday
  assert.deepEqual(yearWindow('2026-12-19'), { from: '2025-12-21', to: '2026-12-19' });
});

test('normalize fills gaps, drops out-of-range days and sanitises counts', () => {
  const w = normalize({
    user: 'u', from: '2026-01-01', to: '2026-01-04',
    days: [{ date: '2026-01-02', count: 3 }, { date: '2025-12-31', count: 9 }, { date: '2026-01-04', count: -5 }, { date: '2026-01-03', count: 'x' }],
    totals: { commits: 2.7, pullRequests: -1 },
  });
  assert.deepEqual(w.days.map((d) => d.count), [0, 3, 0, 0]);
  assert.deepEqual(w.totals, { commits: 2, pullRequests: 0, issues: 0, reviews: 0 });
  assert.equal(w.isSample, false);
});

const body = {
  data: { user: { login: 'octo', contributionsCollection: {
    totalCommitContributions: 5, totalPullRequestContributions: 2, totalIssueContributions: 1, totalPullRequestReviewContributions: 3,
    contributionCalendar: { weeks: [{ contributionDays: [{ date: '2026-01-01', contributionCount: 4 }, { date: '2026-01-02', contributionCount: 0 }] }] },
  } } },
};

test('fromGraphQL maps the API shape', () => {
  const w = fromGraphQL(body, { login: 'octo', from: '2026-01-01', to: '2026-01-02', generatedAt: 'x' });
  assert.deepEqual(w.days, [{ date: '2026-01-01', count: 4 }, { date: '2026-01-02', count: 0 }]);
  assert.deepEqual(w.totals, { commits: 5, pullRequests: 2, issues: 1, reviews: 3 });
});

test('fromGraphQL surfaces API errors and missing users', () => {
  assert.throws(() => fromGraphQL({ errors: [{ message: 'nope' }] }), /nope/);
  assert.throws(() => fromGraphQL({ data: { user: null } }, { login: 'ghost' }), /not found/);
});

test('redact removes the token and token-shaped strings', () => {
  const tok = 'ghp_' + 'A'.repeat(36);
  assert.equal(redact(`bad ${tok} here`, tok), 'bad [redacted] here');
  assert.equal(redact(`leak github_pat_${'b'.repeat(30)}`), 'leak [redacted]');
});

test('fetchWorld sends the token only in the header and never leaks it in errors', async () => {
  const tok = 'ghp_' + 'Z'.repeat(36);
  const prev = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = tok;
  try {
    let seen;
    const fake = async (url, opts) => { seen = { url, opts }; throw new Error(`boom ${tok}`); };
    await assert.rejects(fetchWorld('octo', { today: '2026-12-20', fetchImpl: fake }), (err) => {
      assert.ok(!err.message.includes(tok));
      return true;
    });
    assert.equal(seen.url, 'https://api.github.com/graphql');
    assert.equal(seen.opts.headers.Authorization, `bearer ${tok}`);
    assert.ok(!seen.opts.body.includes(tok));
  } finally {
    if (prev === undefined) delete process.env.GITHUB_TOKEN; else process.env.GITHUB_TOKEN = prev;
  }
});

test('fetchWorld rejects invalid logins and a missing token without network', async () => {
  await assert.rejects(fetchWorld('<bad>'), /Invalid/);
  const prev = process.env.GITHUB_TOKEN;
  delete process.env.GITHUB_TOKEN;
  try { await assert.rejects(fetchWorld('octo'), /GITHUB_TOKEN/); }
  finally { if (prev !== undefined) process.env.GITHUB_TOKEN = prev; }
});
