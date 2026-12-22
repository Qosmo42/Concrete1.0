import { describe, expect, it } from 'vitest';
import { createMemorySql } from '../../src/db/memorySql';
import { ensureSchema } from '../../src/db/migrations';
import { createResolvers, type ForgeResolverRequest } from '../../src/resolvers/index';
import { listAuditEvents } from '../../src/services/auditService';
import { createBudget } from '../../src/services/budgetService';
import {
  buildSpendReportStorageHtml,
  type ConfluenceClient,
  type ConfluenceCreatePageInput,
} from '../../src/services/confluenceService';
import type { JiraClient } from '../../src/services/jiraClient';
import { AuthorizationError } from '../../src/services/roleService';
import type { JiraIssueContext, SpendReportRequest } from '../../src/shared/types';

function createFakeJira(options: {
  admin?: boolean;
  projectAdminKeys?: string[];
  actorNames?: Record<string, string>;
}): JiraClient {
  const dummyIssue: JiraIssueContext = {
    issueKey: 'PLAT-1',
    projectKey: 'PLAT',
    summary: 'Test issue',
    description: '',
    comments: [],
  };
  return {
    async getIssueContext() {
      return dummyIssue;
    },
    async postIssueComment() {
      return { commentId: 'c-1' };
    },
    async getCurrentUserPermissions(projectKey?: string) {
      if (options.admin) {
        return { permissions: { ADMINISTER: true, ADMINISTER_PROJECTS: true } };
      }
      const isProjectAdmin = Boolean(
        projectKey && options.projectAdminKeys?.includes(projectKey.toUpperCase())
      );
      return {
        permissions: {
          ADMINISTER: false,
          ADMINISTER_PROJECTS: isProjectAdmin,
        },
      };
    },
    async getUserProfile(accountId: string) {
      return {
        accountId,
        displayName: options.actorNames?.[accountId] ?? accountId,
      };
    },
  };
}

function createFakeConfluence(overrides?: {
  failSpaces?: boolean;
  failCreatePage?: boolean;
}): { client: ConfluenceClient; createdPages: ConfluenceCreatePageInput[] } {
  const createdPages: ConfluenceCreatePageInput[] = [];
  const client: ConfluenceClient = {
    async listSpaces() {
      if (overrides?.failSpaces) {
        throw new Error('Failed to list Confluence Spaces (HTTP 403): Forbidden');
      }
      return [
        { id: 'sp-eng', key: 'ENG', name: 'Engineering', type: 'global' },
        { id: 'sp-fin', key: 'FIN', name: 'Finance', type: 'global' },
      ];
    },
    async createPage(input) {
      if (overrides?.failCreatePage) {
        throw new Error('Failed to create Confluence page (HTTP 403): Missing write:page:confluence');
      }
      createdPages.push(input);
      return {
        id: `pg-${createdPages.length}`,
        title: input.title,
        url: `https://example.atlassian.net/wiki/spaces/ENG/pages/pg-${createdPages.length}`,
      };
    },
  };
  return { client, createdPages };
}

function makeReq<T>(
  payload: T,
  accountId: string,
  projectKey?: string
): ForgeResolverRequest<T> {
  return {
    payload,
    context: {
      cloudId: 'cloud-1',
      accountId,
      moduleKey: projectKey ? 'slopwatcher-project-page' : 'slopwatcher-global-page',
      extension: {
        type: projectKey ? 'jira:projectPage' : 'jira:globalPage',
        project: projectKey ? { key: projectKey } : undefined,
      },
    },
  };
}

async function seedSpendData(db: ReturnType<typeof createMemorySql>) {
  await ensureSchema(db);
  const runs: unknown[][] = [
    [
      'run-1', 'cloud-1', 'acc-ada', 'Ada <script>alert(1)</script>', 'PLAT', 'PLAT-10',
      'claude', 'gemini/gemini-2.5-flash', 'plan', '', 'live', 'COMPLETED', 'rj-1',
      0, null, 'done', null, 0,
      '2026-04-10T12:15:00.000Z', '2026-04-10T12:00:00.000Z', '2026-04-10T12:01:00.000Z',
    ],
    [
      'run-2', 'cloud-1', 'acc-grace', 'Grace Hopper', 'WEB', 'WEB-5',
      'codex', 'openai/gpt-4.1', 'diff', '', 'live', 'COMPLETED', 'rj-2',
      0, null, 'done', null, 0,
      '2026-04-11T12:15:00.000Z', '2026-04-11T12:00:00.000Z', '2026-04-11T12:02:00.000Z',
    ],
    [
      'run-3', 'cloud-1', 'acc-ada', 'Ada <script>alert(1)</script>', 'PLAT', 'PLAT-11',
      'claude', 'anthropic/claude-sonnet-4', 'review', '', 'simulated', 'COMPLETED', null,
      0, null, 'sim', null, 0,
      '2026-04-12T12:15:00.000Z', '2026-04-12T12:00:00.000Z', '2026-04-12T12:00:30.000Z',
    ],
  ];
  for (const params of runs) {
    await db.execute(
      `INSERT INTO agent_runs (id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, deliverable_style, instructions, execution_mode, status, remote_job_id, reserved_usd, effective_ceiling_usd, deliverable, error_message, jira_comment_posted, expires_at, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params
    );
  }

  const entries: unknown[][] = [
    [
      'se-1', 'run-1', 'cloud-1', 'acc-ada', 'Ada <script>alert(1)</script>', 'PLAT', 'PLAT-10',
      'claude', 'gemini/gemini-2.5-flash', 10000, 2000, 4000, 1.5, 'actual', null,
      '2026-04-10T12:01:00.000Z',
    ],
    [
      'se-2', 'run-2', 'cloud-1', 'acc-grace', 'Grace Hopper', 'WEB', 'WEB-5',
      'codex', 'openai/gpt-4.1', 5000, 1500, 1000, 2.25, 'estimated', null,
      '2026-04-11T12:02:00.000Z',
    ],
    [
      'se-3', 'run-3', 'cloud-1', 'acc-ada', 'Ada <script>alert(1)</script>', 'PLAT', 'PLAT-11',
      'claude', 'anthropic/claude-sonnet-4', 8000, 3000, 0, 9.99, 'simulated', null,
      '2026-04-12T12:00:30.000Z',
    ],
  ];
  for (const params of entries) {
    await db.execute(
      `INSERT INTO spend_entries (id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params
    );
  }

  await createBudget(
    db,
    { cloudId: 'cloud-1', accountId: 'acc-admin', actorName: 'Admin User' },
    {
      scope: 'project',
      scopeKey: 'PLAT',
      label: 'PLAT Monthly',
      limitUsd: 1.8,
      warningThresholdPct: 80,
      hardCap: true,
    },
    { now: () => new Date('2026-04-01T00:00:00.000Z') }
  );
}

describe('Ticket 06: On-Demand Confluence Spend Reports & Resolver Integration', () => {
  it('lists Confluence Spaces for Admin and Manager, and blocks Member with 403', async () => {
    const db = createMemorySql();
    const { client: confluence } = createFakeConfluence();

    const adminResolvers = createResolvers({
      db,
      jira: createFakeJira({ admin: true }),
      confluence,
    });
    const adminSpaces = await adminResolvers.handlers.listConfluenceSpaces(makeReq({}, 'acc-admin'));
    expect(adminSpaces).toHaveLength(2);
    expect(adminSpaces[0].key).toBe('ENG');

    const managerResolvers = createResolvers({
      db,
      jira: createFakeJira({ projectAdminKeys: ['PLAT'] }),
      confluence,
    });
    const managerSpaces = await managerResolvers.handlers.listConfluenceSpaces(
      makeReq({}, 'acc-mgr', 'PLAT')
    );
    expect(managerSpaces).toHaveLength(2);

    const memberResolvers = createResolvers({
      db,
      jira: createFakeJira({ admin: false, projectAdminKeys: [] }),
      confluence,
    });
    await expect(
      memberResolvers.handlers.listConfluenceSpaces(makeReq({}, 'acc-mem'))
    ).rejects.toBeInstanceOf(AuthorizationError);
  });

  it('publishes an org-wide Confluence Storage XHTML report escaping XSS, excluding Simulated by default, and logging report.published', async () => {
    const db = createMemorySql();
    await seedSpendData(db);
    const { client: confluence, createdPages } = createFakeConfluence();

    const resolvers = createResolvers({
      db,
      jira: createFakeJira({ admin: true, actorNames: { 'acc-admin': 'Ada Admin' } }),
      confluence,
      now: () => new Date('2026-04-15T09:00:00.000Z'),
    });

    const req: SpendReportRequest = {
      title: 'April Executive Spend <script>evil()</script>',
      spaceId: 'sp-eng',
      spaceKey: 'ENG',
      projectKey: null,
      startDate: '2026-04-01',
      endDate: '2026-04-30',
      includeSimulated: false,
    };

    const result = await resolvers.handlers.publishSpendReport(makeReq(req, 'acc-admin'));
    expect(result.pageId).toBe('pg-1');
    expect(result.url).toBe('https://example.atlassian.net/wiki/spaces/ENG/pages/pg-1');
    expect(createdPages).toHaveLength(1);

    const html = createdPages[0].storageBody;
    // Escapes XSS in title and actor names
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;evil()&lt;/script&gt;');
    expect(html).toContain('Ada &lt;script&gt;alert(1)&lt;/script&gt;');

    // Sections present
    expect(html).toContain('Executive KPIs');
    expect(html).toContain('Cost Basis Breakdown');
    expect(html).toContain('Top Projects');
    expect(html).toContain('Agents Breakdown');
    expect(html).toContain('Backing Models Breakdown');
    expect(html).toContain('Employee Rankings');
    expect(html).toContain('Budget Status &amp; Alerts');

    // Data accuracy: real spend = 1.50 + 2.25 = 3.75; simulated 9.99 excluded
    expect(html).toContain('$3.75');
    expect(html).toContain('Real Spend Only (Simulated excluded)');
    expect(html).toContain('Simulated Spend (Excluded)');
    expect(html).toContain('PLAT');
    expect(html).toContain('WEB');
    expect(html).toContain('gemini/gemini-2.5-flash');
    expect(html).toContain('openai/gpt-4.1');
    expect(html).toContain('WARNING'); // 1.50 / 1.80 = 83.3%

    // Verify audit event
    const events = await listAuditEvents(db, { cloudId: 'cloud-1', eventType: 'report.published' });
    expect(events).toHaveLength(1);
    expect(events[0].actorAccountId).toBe('acc-admin');
    const meta = JSON.parse(events[0].metadataJson);
    expect(meta.url).toBe(result.url);
    expect(meta.scope).toBe('org');
    expect(meta.includeSimulated).toBe(false);
    expect(meta.startDate).toBe('2026-04-01');
    expect(meta.endDate).toBe('2026-04-30');
  });

  it('includes Simulated spend when includeSimulated is true', async () => {
    const db = createMemorySql();
    await seedSpendData(db);
    const { client: confluence, createdPages } = createFakeConfluence();

    const resolvers = createResolvers({
      db,
      jira: createFakeJira({ admin: true }),
      confluence,
      now: () => new Date('2026-04-15T09:00:00.000Z'),
    });

    await resolvers.handlers.publishSpendReport(
      makeReq(
        {
          spaceId: 'sp-eng',
          spaceKey: 'ENG',
          projectKey: null,
          startDate: '2026-04-01',
          endDate: '2026-04-30',
          includeSimulated: true,
        },
        'acc-admin'
      )
    );

    const html = createdPages[0].storageBody;
    expect(html).toContain('Includes Simulated Spend');
    expect(html).toContain('Simulated Spend (Included)');
    expect(html).toContain('$9.99');
    expect(html).toContain('anthropic/claude-sonnet-4');
  });

  it('blocks Members from publishing reports and blocks Managers from org-wide or foreign-project reports', async () => {
    const db = createMemorySql();
    await seedSpendData(db);
    const { client: confluence, createdPages } = createFakeConfluence();

    const memberResolvers = createResolvers({
      db,
      jira: createFakeJira({ admin: false, projectAdminKeys: [] }),
      confluence,
    });
    await expect(
      memberResolvers.handlers.publishSpendReport(
        makeReq(
          {
            spaceId: 'sp-eng',
            projectKey: 'PLAT',
            startDate: '2026-04-01',
            endDate: '2026-04-30',
            includeSimulated: false,
          },
          'acc-mem'
        )
      )
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    const managerResolvers = createResolvers({
      db,
      jira: createFakeJira({ projectAdminKeys: ['PLAT'] }),
      confluence,
    });

    // Org-wide blocked
    await expect(
      managerResolvers.handlers.publishSpendReport(
        makeReq(
          {
            spaceId: 'sp-eng',
            projectKey: null,
            startDate: '2026-04-01',
            endDate: '2026-04-30',
            includeSimulated: false,
          },
          'acc-mgr'
        )
      )
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // Foreign project WEB blocked
    await expect(
      managerResolvers.handlers.publishSpendReport(
        makeReq(
          {
            spaceId: 'sp-eng',
            projectKey: 'WEB',
            startDate: '2026-04-01',
            endDate: '2026-04-30',
            includeSimulated: false,
          },
          'acc-mgr'
        )
      )
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // Own project PLAT succeeds and excludes WEB data
    const platRes = await managerResolvers.handlers.publishSpendReport(
      makeReq(
        {
          spaceId: 'sp-eng',
          spaceKey: 'ENG',
          projectKey: 'PLAT',
          startDate: '2026-04-01',
          endDate: '2026-04-30',
          includeSimulated: false,
        },
        'acc-mgr',
        'PLAT'
      )
    );
    expect(platRes.pageId).toBe('pg-1');
    expect(createdPages[0].storageBody).toContain('Project PLAT');
    expect(createdPages[0].storageBody).toContain('$1.50');
    expect(createdPages[0].storageBody).not.toContain('openai/gpt-4.1');
  });

  it('propagates Confluence API failures gracefully without recording a false audit event', async () => {
    const db = createMemorySql();
    await seedSpendData(db);
    const { client: confluence } = createFakeConfluence({ failCreatePage: true });

    const resolvers = createResolvers({
      db,
      jira: createFakeJira({ admin: true }),
      confluence,
    });

    await expect(
      resolvers.handlers.publishSpendReport(
        makeReq(
          {
            spaceId: 'sp-eng',
            projectKey: null,
            startDate: '2026-04-01',
            endDate: '2026-04-30',
            includeSimulated: false,
          },
          'acc-admin'
        )
      )
    ).rejects.toThrow(/HTTP 403/);

    const events = await listAuditEvents(db, { cloudId: 'cloud-1', eventType: 'report.published' });
    expect(events).toHaveLength(0);
  });

  it('enforces canManageBudget, Admin-only governance resolvers, and Role-scoped analytics through resolvers', async () => {
    const db = createMemorySql();
    await seedSpendData(db);
    const { client: confluence } = createFakeConfluence();

    const memberResolvers = createResolvers({
      db,
      jira: createFakeJira({ admin: false, projectAdminKeys: [] }),
      confluence,
    });

    // Member blocked from creating budgets and Admin governance APIs
    await expect(
      memberResolvers.handlers.createBudget(
        makeReq({ scope: 'project', scopeKey: 'PLAT', limitUsd: 10 }, 'acc-ada')
      )
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      memberResolvers.handlers.listAuditEvents(makeReq({}, 'acc-ada'))
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      memberResolvers.handlers.listAllPricingSnapshots(makeReq({}, 'acc-ada'))
    ).rejects.toMatchObject({ statusCode: 403 });

    // Member rankings only return own row
    const memberRankings = await memberResolvers.handlers.getEmployeeRankings(
      makeReq({}, 'acc-ada')
    );
    expect(memberRankings).toHaveLength(1);
    expect(memberRankings[0].accountId).toBe('acc-ada');
    expect(memberRankings[0].rank).toBe(2); // Grace ($2.25) is #1, Ada ($1.50) is #2

    // Manager can manage PLAT project budget, blocked from employee budget and Audit Log
    const managerResolvers = createResolvers({
      db,
      jira: createFakeJira({ projectAdminKeys: ['PLAT'] }),
      confluence,
    });
    const created = await managerResolvers.handlers.createBudget(
      makeReq({ scope: 'project', scopeKey: 'PLAT', limitUsd: 100 }, 'acc-mgr', 'PLAT')
    );
    expect(created.scopeKey).toBe('PLAT');

    await expect(
      managerResolvers.handlers.createBudget(
        makeReq({ scope: 'employee', scopeKey: 'acc-ada', limitUsd: 50 }, 'acc-mgr', 'PLAT')
      )
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      managerResolvers.handlers.getGatewayHealth(makeReq({}, 'acc-mgr', 'PLAT'))
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('buildSpendReportStorageHtml omits Employee Rankings section when rankings array is empty', () => {
    const html = buildSpendReportStorageHtml({
      title: 'Empty Rankings Report',
      startDate: '2026-04-01',
      endDate: '2026-04-30',
      projectKey: 'PLAT',
      includeSimulated: false,
      generatedAt: '2026-04-15T00:00:00.000Z',
      generatedBy: 'Admin',
      summary: {
        totalRealSpendUsd: 0,
        totalSimulatedSpendUsd: 0,
        activeRunsCount: 0,
        totalRunsCount: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalCachedTokens: 0,
        estimatedCacheSavingsUsd: 0,
        activeBudgetAlertsCount: 0,
        byDate: [],
        byAgent: [],
        byBackingModel: [],
        byProject: [],
        byCostBasis: [],
      },
      rankings: [],
      budgetStatuses: [],
    });
    expect(html).not.toContain('Employee Rankings');
    expect(html).toContain('Empty Rankings Report');
  });
});
