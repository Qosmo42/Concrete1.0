// GitHub GraphQL fetch. The token is read only from process.env.GITHUB_TOKEN,
// is sent only in the Authorization header to api.github.com, and is never
// logged, returned, or written anywhere.

import { normalize } from './normalize.js';
import { yearWindow } from '../dates.js';
import { isValidLogin } from '../escape.js';

const ENDPOINT = 'https://api.github.com/graphql';

export const QUERY = `query Isleforge($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    login
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalPullRequestReviewContributions
      contributionCalendar {
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

/** Remove anything token-shaped from a message before it can be shown. */
export function redact(message, token) {
  let m = String(message ?? '');
  if (token) m = m.split(token).join('[redacted]');
  return m.replace(/\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[redacted]');
}

/** Pure: turn a GraphQL response body into world data. Exported for tests. */
export function fromGraphQL(body, { login, from, to, generatedAt } = {}) {
  if (body?.errors?.length) {
    throw new Error(`GitHub API error: ${body.errors.map((e) => e.message).join('; ')}`);
  }
  const user = body?.data?.user;
  if (!user) throw new Error(`GitHub user not found: ${login}`);
  const cc = user.contributionsCollection;
  const days = cc.contributionCalendar.weeks.flatMap((w) =>
    w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount })));
  return normalize({
    user: user.login,
    isSample: false,
    from,
    to,
    days,
    generatedAt,
    // restrictedContributionsCount is deliberately never requested or added.
    totals: {
      commits: cc.totalCommitContributions,
      pullRequests: cc.totalPullRequestContributions,
      issues: cc.totalIssueContributions,
      reviews: cc.totalPullRequestReviewContributions,
    },
  });
}

export async function fetchWorld(login, { today = new Date().toISOString().slice(0, 10), fetchImpl = globalThis.fetch } = {}) {
  if (!isValidLogin(login)) throw new Error('Invalid GitHub username.');
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN is not set. Use --sample for offline sample data.');

  const { from, to } = yearWindow(today);
  let res;
  try {
    res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'isleforge',
      },
      body: JSON.stringify({
        query: QUERY,
        variables: { login, from: `${from}T00:00:00Z`, to: `${to}T23:59:59Z` },
      }),
    });
  } catch (err) {
    throw new Error(redact(`Network error contacting GitHub: ${err.message}`, token));
  }
  if (!res.ok) throw new Error(`GitHub API responded ${res.status}.`);
  const body = await res.json();
  try {
    // Day-granular timestamp so re-running on the same day changes nothing.
    return fromGraphQL(body, { login, from, to, generatedAt: `${today}T00:00:00.000Z` });
  } catch (err) {
    throw new Error(redact(err.message, token));
  }
}
