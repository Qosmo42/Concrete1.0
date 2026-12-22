import type { SqlExecutor } from '../db/sqlClient';
import type {
  AnalyticsSummary,
  BudgetStatus,
  EmployeeRankingRow,
  Role,
  SpendReportRequest,
  SpendReportResult,
} from '../shared/types';
import { getAnalyticsSummary, getEmployeeRankings, type AnalyticsScope } from './analyticsService';
import { recordAuditEvent } from './auditService';
import { listBudgetStatuses } from './budgetService';
import { assertRole, AuthorizationError } from './roleService';

export interface ConfluenceSpace {
  id: string;
  key: string;
  name: string;
  type?: string;
}

export interface ConfluenceCreatePageInput {
  spaceId: string;
  title: string;
  storageBody: string;
}

export interface ConfluenceCreatedPage {
  id: string;
  title: string;
  url: string;
}

/**
 * Abstraction over Confluence Cloud REST API v2 calls so tests can inject a deterministic fake.
 */
export interface ConfluenceClient {
  listSpaces(): Promise<ConfluenceSpace[]>;
  createPage(input: ConfluenceCreatePageInput): Promise<ConfluenceCreatedPage>;
}

export interface ConfluenceActorContext {
  cloudId: string;
  accountId: string;
  actorName: string;
}

export interface PublishSpendReportDeps {
  db: SqlExecutor;
  confluence?: ConfluenceClient;
  now?: () => Date;
}

export interface BuildSpendReportHtmlInput {
  title: string;
  startDate: string;
  endDate: string;
  projectKey?: string | null;
  includeSimulated: boolean;
  generatedAt: string;
  generatedBy: string;
  summary: AnalyticsSummary;
  rankings?: EmployeeRankingRow[];
  budgetStatuses: BudgetStatus[];
}

interface ConfluenceSpacesApiResponse {
  results?: Array<{
    id?: string;
    key?: string;
    name?: string;
    type?: string;
  }>;
}

interface ConfluencePageApiResponse {
  id?: string;
  title?: string;
  _links?: {
    base?: string;
    webui?: string;
  };
}

function buildConfluencePageUrl(links?: { base?: string; webui?: string }, pageId?: string): string {
  const base = links?.base ? links.base.replace(/\/+$/, '') : '';
  const webui = links?.webui ? (links.webui.startsWith('/') ? links.webui : `/${links.webui}`) : '';
  if (base && webui) {
    return `${base}${webui}`;
  }
  if (webui) {
    return webui;
  }
  return pageId ? `/wiki/pages/${encodeURIComponent(pageId)}` : '/wiki';
}

/**
 * Creates a production ConfluenceClient backed by `@forge/api` Confluence REST API v2.
 * Uses `asUser()` so the caller only sees spaces and publishes pages they have permission for.
 */
export function createForgeConfluenceClient(): ConfluenceClient {
  return {
    async listSpaces(): Promise<ConfluenceSpace[]> {
      const api = await import('@forge/api');
      const { route } = api;
      const response = await api.default
        .asUser()
        .requestConfluence(route`/wiki/api/v2/spaces?limit=50`, {
          headers: {
            Accept: 'application/json',
          },
        });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(
          `Failed to list Confluence Spaces (HTTP ${response.status}): ${body || response.statusText}`
        );
      }

      const data = (await response.json().catch(() => ({}))) as ConfluenceSpacesApiResponse;
      const results = Array.isArray(data.results) ? data.results : [];
      return results
        .filter((space) => space && space.id && space.key && space.name)
        .map((space) => ({
          id: String(space.id),
          key: String(space.key),
          name: String(space.name),
          type: space.type ? String(space.type) : undefined,
        }));
    },

    async createPage(input: ConfluenceCreatePageInput): Promise<ConfluenceCreatedPage> {
      const api = await import('@forge/api');
      const { route } = api;
      const response = await api.default
        .asUser()
        .requestConfluence(route`/wiki/api/v2/pages`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            spaceId: input.spaceId,
            status: 'current',
            title: input.title,
            body: {
              representation: 'storage',
              value: input.storageBody,
            },
          }),
        });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(
          `Failed to create Confluence page (HTTP ${response.status}): ${body || response.statusText}`
        );
      }

      const data = (await response.json().catch(() => ({}))) as ConfluencePageApiResponse;
      const id = String(data.id ?? '');
      const title = String(data.title ?? input.title);
      return {
        id,
        title,
        url: buildConfluencePageUrl(data._links, id),
      };
    },
  };
}

/**
 * Escapes HTML/XML special characters for safe Confluence Storage Format XHTML output.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return '$0.00';
  if (Math.abs(value) > 0 && Math.abs(value) < 0.01) {
    return `$${value.toFixed(4)}`;
  }
  return `$${value.toFixed(2)}`;
}

function formatCount(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Math.round(value).toLocaleString('en-US');
}

function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Builds presentation-ready Confluence Storage Format XHTML for a Spend Report.
 * Escapes all dynamic/user-supplied strings to prevent XSS or malformed XHTML.
 */
export function buildSpendReportStorageHtml(input: BuildSpendReportHtmlInput): string {
  const scopeLabel = input.projectKey
    ? `Project ${escapeHtml(input.projectKey)}`
    : 'Organization-Wide';
  const basisNote = input.includeSimulated
    ? 'Includes Simulated Spend (Actual + Estimated + Simulated)'
    : 'Real Spend Only (Simulated excluded)';

  const { summary } = input;
  const kpiRows: Array<[string, string]> = [
    ['Total Real Spend', formatUsd(summary.totalRealSpendUsd)],
  ];
  if (input.includeSimulated) {
    kpiRows.push(['Simulated Spend (Included)', formatUsd(summary.totalSimulatedSpendUsd)]);
  } else if (summary.totalSimulatedSpendUsd > 0) {
    kpiRows.push([
      'Simulated Spend (Excluded)',
      `${formatUsd(summary.totalSimulatedSpendUsd)} (not counted in totals)`,
    ]);
  }
  kpiRows.push(
    ['Active / Total Agent Runs', `${formatCount(summary.activeRunsCount)} / ${formatCount(summary.totalRunsCount)}`],
    ['Input Tokens', formatCount(summary.totalInputTokens)],
    ['Output Tokens', formatCount(summary.totalOutputTokens)],
    ['Cached Tokens', formatCount(summary.totalCachedTokens)],
    ['Estimated Cache Savings', formatUsd(summary.estimatedCacheSavingsUsd)],
    ['Active Budget Alerts', formatCount(summary.activeBudgetAlertsCount)]
  );

  const kpiTableHtml = `<table><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody>${kpiRows
    .map(([label, val]) => `<tr><td><strong>${escapeHtml(label)}</strong></td><td>${escapeHtml(val)}</td></tr>`)
    .join('')}</tbody></table>`;

  const costBasisRowsHtml =
    summary.byCostBasis.length === 0
      ? '<tr><td colspan="3">No Spend Entries in the selected date range.</td></tr>'
      : summary.byCostBasis
          .map(
            (row) =>
              `<tr><td>${escapeHtml(capitalize(row.costBasis))}</td><td>${escapeHtml(formatUsd(row.spendUsd))}</td><td>${escapeHtml(formatCount(row.runsCount))}</td></tr>`
          )
          .join('');

  const topProjectsRowsHtml =
    summary.byProject.length === 0
      ? '<tr><td colspan="4">No Project spend in the selected date range.</td></tr>'
      : summary.byProject
          .slice(0, 15)
          .map(
            (row) =>
              `<tr><td>${escapeHtml(row.projectKey)}</td><td>${escapeHtml(formatUsd(row.spendUsd))}</td><td>${escapeHtml(formatCount(row.runsCount))}</td><td>${escapeHtml(formatCount(row.tokens))}</td></tr>`
          )
          .join('');

  const agentsRowsHtml =
    summary.byAgent.length === 0
      ? '<tr><td colspan="4">No Agent spend in the selected date range.</td></tr>'
      : summary.byAgent
          .map(
            (row) =>
              `<tr><td>${escapeHtml(capitalize(row.agent))}</td><td>${escapeHtml(formatUsd(row.spendUsd))}</td><td>${escapeHtml(formatCount(row.runsCount))}</td><td>${escapeHtml(formatCount(row.tokens))}</td></tr>`
          )
          .join('');

  const modelsRowsHtml =
    summary.byBackingModel.length === 0
      ? '<tr><td colspan="4">No Backing Model spend in the selected date range.</td></tr>'
      : summary.byBackingModel
          .map(
            (row) =>
              `<tr><td><code>${escapeHtml(row.backingModel)}</code></td><td>${escapeHtml(formatUsd(row.spendUsd))}</td><td>${escapeHtml(formatCount(row.runsCount))}</td><td>${escapeHtml(formatCount(row.tokens))}</td></tr>`
          )
          .join('');

  const rankingsSectionHtml =
    input.rankings && input.rankings.length > 0
      ? `<h2>Employee Rankings</h2><table><thead><tr><th>Rank</th><th>Employee</th><th>Total Spend</th><th>Runs</th><th>Unique Issues</th><th>Avg Cost / Issue</th><th>Budget Utilization</th></tr></thead><tbody>${input.rankings
          .map((row) => {
            const utilText =
              row.budgetLimitUsd !== null && row.budgetUtilizationPct !== null
                ? `${row.budgetUtilizationPct.toFixed(1)}% of ${formatUsd(row.budgetLimitUsd)}`
                : 'No Budget';
            return `<tr><td>#${escapeHtml(String(row.rank))}</td><td>${escapeHtml(row.actorName)}</td><td>${escapeHtml(formatUsd(row.totalSpendUsd))}</td><td>${escapeHtml(formatCount(row.runsCount))}</td><td>${escapeHtml(formatCount(row.uniqueIssuesCount))}</td><td>${escapeHtml(formatUsd(row.avgCostPerIssueUsd))}</td><td>${escapeHtml(utilText)}</td></tr>`;
          })
          .join('')}</tbody></table>`
      : '';

  const budgetsRowsHtml =
    input.budgetStatuses.length === 0
      ? '<tr><td colspan="6">No active Budgets configured in this scope.</td></tr>'
      : input.budgetStatuses
          .map((bs) => {
            const state = bs.isExhausted
              ? 'EXHAUSTED'
              : bs.isWarning
                ? 'WARNING'
                : 'OK';
            return `<tr><td>${escapeHtml(capitalize(bs.budget.scope))}</td><td>${escapeHtml(bs.budget.label || bs.budget.scopeKey)}</td><td>${escapeHtml(formatUsd(bs.periodSpendUsd))}</td><td>${escapeHtml(formatUsd(bs.budget.limitUsd))}</td><td>${escapeHtml(`${bs.utilizationPct.toFixed(1)}%`)}</td><td><strong>${escapeHtml(state)}</strong></td></tr>`;
          })
          .join('');

  return [
    `<h1>${escapeHtml(input.title)}</h1>`,
    `<p><strong>Scope:</strong> ${scopeLabel} | <strong>Date Range:</strong> ${escapeHtml(input.startDate)} to ${escapeHtml(input.endDate)} (UTC) | <strong>Cost Basis Policy:</strong> ${escapeHtml(basisNote)}</p>`,
    `<p><em>Generated by ${escapeHtml(input.generatedBy)} at ${escapeHtml(input.generatedAt)}</em></p>`,
    `<h2>Executive KPIs</h2>`,
    kpiTableHtml,
    `<h2>Cost Basis Breakdown</h2>`,
    `<table><thead><tr><th>Cost Basis</th><th>Spend (USD)</th><th>Entries</th></tr></thead><tbody>${costBasisRowsHtml}</tbody></table>`,
    `<h2>Top Projects</h2>`,
    `<table><thead><tr><th>Project</th><th>Spend (USD)</th><th>Runs</th><th>Tokens</th></tr></thead><tbody>${topProjectsRowsHtml}</tbody></table>`,
    `<h2>Agents Breakdown</h2>`,
    `<table><thead><tr><th>Agent</th><th>Spend (USD)</th><th>Runs</th><th>Tokens</th></tr></thead><tbody>${agentsRowsHtml}</tbody></table>`,
    `<h2>Backing Models Breakdown</h2>`,
    `<table><thead><tr><th>Backing Model</th><th>Spend (USD)</th><th>Runs</th><th>Tokens</th></tr></thead><tbody>${modelsRowsHtml}</tbody></table>`,
    rankingsSectionHtml,
    `<h2>Budget Status &amp; Alerts</h2>`,
    `<table><thead><tr><th>Scope</th><th>Budget</th><th>Spend</th><th>Limit</th><th>Utilization</th><th>Status</th></tr></thead><tbody>${budgetsRowsHtml}</tbody></table>`,
  ].join('\n');
}

function isBudgetInReportScope(
  bs: BudgetStatus,
  projectKey: string | null,
  role: Role,
  allowedProjects?: string[]
): boolean {
  const { scope, scopeKey } = bs.budget;
  if (projectKey) {
    if (scope === 'project') return scopeKey === projectKey;
    if (scope === 'issue') return scopeKey.startsWith(`${projectKey}-`);
    return false;
  }
  if (role === 'Manager' && allowedProjects !== undefined) {
    if (scope === 'project') return allowedProjects.includes(scopeKey);
    if (scope === 'issue') {
      const prefix = scopeKey.split('-')[0];
      return allowedProjects.includes(prefix);
    }
    return false;
  }
  return true;
}

/**
 * Lists Confluence Spaces accessible to the current user (Admin or Manager only).
 */
export async function listConfluenceSpaces(
  confluence: ConfluenceClient | undefined,
  role: Role
): Promise<ConfluenceSpace[]> {
  assertRole(role, ['Admin', 'Manager'], 'Forbidden: Members cannot list Confluence Spaces for Spend Reports.');
  if (!confluence) {
    throw new Error('Confluence client is not configured.');
  }
  return confluence.listSpaces();
}

/**
 * Generates and publishes a Spend Report page to Confluence REST API v2 and logs
 * a `report.published` Audit Event. Enforces Role and project boundaries server-side.
 */
export async function publishSpendReport(
  deps: PublishSpendReportDeps,
  ctx: ConfluenceActorContext,
  role: Role,
  request: SpendReportRequest,
  allowedProjects?: string[]
): Promise<SpendReportResult> {
  assertRole(role, ['Admin', 'Manager'], 'Forbidden: Members cannot publish Spend Reports.');

  const normalizedProjectKey = request.projectKey ? request.projectKey.trim().toUpperCase() : null;

  if (role === 'Manager') {
    if (!normalizedProjectKey) {
      throw new AuthorizationError(
        role,
        ['Admin'],
        'Forbidden: Managers cannot publish organization-wide Spend Reports. Select an administered Project.'
      );
    }
    if (allowedProjects !== undefined && !allowedProjects.includes(normalizedProjectKey)) {
      throw new AuthorizationError(
        role,
        ['Admin'],
        `Forbidden: Manager does not administer Project ${normalizedProjectKey}.`
      );
    }
  }

  const spaceId = (request.spaceId ?? '').trim();
  if (!spaceId) {
    throw new Error('spaceId is required to publish a Spend Report.');
  }
  const startDate = (request.startDate ?? '').trim();
  const endDate = (request.endDate ?? '').trim();
  if (!startDate || !endDate) {
    throw new Error('startDate and endDate are required to publish a Spend Report.');
  }
  if (!deps.confluence) {
    throw new Error('Confluence client is not configured.');
  }

  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  const includeSimulated = Boolean(request.includeSimulated);
  const scope: AnalyticsScope = {
    role,
    accountId: ctx.accountId,
    allowedProjects,
  };
  const filter = {
    startDate,
    endDate,
    projectKey: normalizedProjectKey ?? undefined,
    includeSimulated,
  };

  const [summary, rankings, allBudgets] = await Promise.all([
    getAnalyticsSummary(deps.db, ctx.cloudId, filter, scope, { nowIso }),
    getEmployeeRankings(deps.db, ctx.cloudId, filter, scope, { nowIso }),
    listBudgetStatuses(deps.db, ctx.cloudId, { includeInactive: false }, nowIso),
  ]);

  const scopedBudgets = allBudgets.filter((bs) =>
    isBudgetInReportScope(bs, normalizedProjectKey, role, allowedProjects)
  );

  const defaultTitle = normalizedProjectKey
    ? `SlopWatcher Report — ${normalizedProjectKey} (${startDate} to ${endDate})`
    : `SlopWatcher Report — Organization-Wide (${startDate} to ${endDate})`;
  const title = request.title?.trim() || defaultTitle;

  const storageBody = buildSpendReportStorageHtml({
    title,
    startDate,
    endDate,
    projectKey: normalizedProjectKey,
    includeSimulated,
    generatedAt: nowIso,
    generatedBy: ctx.actorName,
    summary,
    rankings,
    budgetStatuses: scopedBudgets,
  });

  const created = await deps.confluence.createPage({
    spaceId,
    title,
    storageBody,
  });

  await recordAuditEvent(deps.db, {
    cloudId: ctx.cloudId,
    actorAccountId: ctx.accountId,
    actorName: ctx.actorName,
    eventType: 'report.published',
    projectKey: normalizedProjectKey,
    summary: `Published Spend Report "${created.title}" to Confluence Space ${request.spaceKey ?? spaceId}`,
    metadata: {
      pageId: created.id,
      title: created.title,
      url: created.url,
      spaceId,
      spaceKey: request.spaceKey ?? null,
      scope: normalizedProjectKey ? `project:${normalizedProjectKey}` : 'org',
      projectKey: normalizedProjectKey,
      startDate,
      endDate,
      includeSimulated,
      totalRealSpendUsd: summary.totalRealSpendUsd,
      totalSimulatedSpendUsd: summary.totalSimulatedSpendUsd,
    },
    createdAt: nowIso,
  });

  return {
    pageId: created.id,
    title: created.title,
    url: created.url,
    spaceId,
    publishedAt: nowIso,
  };
}
