import Resolver from '@forge/resolver';
import { ensureSchema } from '../db/migrations';
import { createForgeSqlExecutor } from '../db/sqlClient';
import {
  getAnalyticsSummary,
  getEmployeeRankings,
  getTaskSpendTable,
  type AnalyticsScope,
} from '../services/analyticsService';
import {
  createBudget,
  deactivateBudget,
  getBudgetById,
  listBudgets,
  listBudgetStatuses,
  updateBudget,
  type CreateBudgetInput,
  type ListBudgetsFilter,
  type UpdateBudgetPatch,
} from '../services/budgetService';
import {
  createForgeConfluenceClient,
  listConfluenceSpaces,
  publishSpendReport,
  type ConfluenceClient,
} from '../services/confluenceService';
import { clearDemoData, seedDemoData } from '../services/demoDataService';
import { createForgeJiraClient } from '../services/jiraClient';
import { createForgeRemoteClient } from '../services/remoteClient';
import {
  assertRole,
  canManageBudget,
  getAdministeredProjects,
  listRoleOverrides,
  removeRoleOverride,
  resolveUserRole,
  setRoleOverride,
  type SetRoleOverrideInput,
} from '../services/roleService';
import {
  getAgentRunStatus,
  getIssuePanelData,
  startAgentRun,
  type AppDependencies,
  type ResolverContext,
} from '../services/runService';
import {
  createNewPricingSnapshotVersion,
  getGatewayHealth,
  listAllPricingSnapshots,
  listProjectWorkspaces,
  queryAuditEvents,
  removeProjectWorkspace,
  setProjectWorkspace,
  type AuditLogQueryFilter,
  type CreatePricingSnapshotInput,
  type SetProjectWorkspaceInput,
} from '../services/settingsService';
import type {
  AnalyticsFilter,
  BudgetScope,
  Role,
  RunStartInput,
  SpendReportRequest,
} from '../shared/types';

export interface FullAppDependencies extends AppDependencies {
  confluence?: ConfluenceClient;
}

export interface ForgeResolverRequest<TPayload = Record<string, unknown>> {
  payload: TPayload;
  context: {
    cloudId?: string;
    accountId?: string;
    moduleKey?: string;
    extension?: {
      type?: string;
      issue?: { key?: string; id?: string };
      project?: { key?: string; id?: string };
    };
  };
}

export interface AppBootstrapData {
  cloudId: string;
  accountId: string;
  actorName: string;
  role: Role;
  moduleType: string;
  issueKey: string | null;
  projectKey: string | null;
}

export function extractResolverContext(
  req: ForgeResolverRequest<unknown>,
  fallbackActorName?: string
): ResolverContext {
  const ctx = req.context ?? {};
  const cloudId = ctx.cloudId ?? 'local-dev-cloud';
  const accountId = ctx.accountId ?? 'anonymous';
  const issueKey = ctx.extension?.issue?.key;
  const projectKey = ctx.extension?.project?.key ?? (issueKey ? issueKey.split('-')[0] : undefined);
  return {
    cloudId,
    accountId,
    actorName: fallbackActorName ?? accountId,
    issueKey,
    projectKey,
  };
}

async function resolveActorContext(
  deps: FullAppDependencies,
  req: ForgeResolverRequest<unknown>
): Promise<ResolverContext> {
  const base = extractResolverContext(req);
  if (base.accountId && base.accountId !== 'anonymous') {
    try {
      const profile = await deps.jira.getUserProfile(base.accountId);
      if (profile.displayName) {
        return { ...base, actorName: profile.displayName };
      }
    } catch {
      // Keep accountId fallback when profile lookup is unavailable.
    }
  }
  return base;
}

async function collectCandidateProjectKeys(
  deps: FullAppDependencies,
  cloudId: string,
  extraProjectKey?: string | null
): Promise<string[]> {
  await ensureSchema(deps.db);
  const [spendProjects, runProjects, budgetProjects] = await Promise.all([
    deps.db.execute<{ project_key: string }>(
      `SELECT DISTINCT project_key FROM spend_entries WHERE cloud_id = ?`,
      [cloudId]
    ),
    deps.db.execute<{ project_key: string }>(
      `SELECT DISTINCT project_key FROM agent_runs WHERE cloud_id = ?`,
      [cloudId]
    ),
    deps.db.execute<{ scope_key: string }>(
      `SELECT DISTINCT scope_key FROM budgets WHERE cloud_id = ? AND scope = 'project'`,
      [cloudId]
    ),
  ]);

  const keys = new Set<string>();
  for (const r of spendProjects) {
    if (r.project_key) keys.add(String(r.project_key));
  }
  for (const r of runProjects) {
    if (r.project_key) keys.add(String(r.project_key));
  }
  for (const r of budgetProjects) {
    if (r.scope_key) keys.add(String(r.scope_key));
  }
  if (extraProjectKey && extraProjectKey.trim()) {
    keys.add(extraProjectKey.trim().toUpperCase());
  }
  return Array.from(keys);
}

async function resolveRoleAndScope(
  deps: FullAppDependencies,
  ctx: ResolverContext,
  projectKeyOverride?: string | null
): Promise<{ role: Role; allowedProjects?: string[]; scope: AnalyticsScope }> {
  const effectiveProjectKey = projectKeyOverride ?? ctx.projectKey;
  const role = await resolveUserRole(
    deps.db,
    deps.jira,
    ctx.cloudId,
    ctx.accountId,
    effectiveProjectKey ?? undefined
  );

  if (role === 'Manager') {
    let allowedProjects: string[];
    const jiraHasHook =
      typeof (deps.jira as { getAdministeredProjects?: unknown }).getAdministeredProjects ===
      'function';
    if (effectiveProjectKey) {
      allowedProjects = await getAdministeredProjects(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        [effectiveProjectKey.trim().toUpperCase()]
      );
    } else if (jiraHasHook) {
      allowedProjects = await getAdministeredProjects(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId
      );
    } else {
      const candidates = await collectCandidateProjectKeys(deps, ctx.cloudId, ctx.projectKey);
      allowedProjects = await getAdministeredProjects(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        candidates
      );
    }
    return {
      role,
      allowedProjects,
      scope: { role, accountId: ctx.accountId, allowedProjects },
    };
  }

  return {
    role,
    scope: { role, accountId: ctx.accountId },
  };
}

function budgetTargetProjectKey(scope: BudgetScope, scopeKey: string): string | null {
  if (scope === 'project') {
    return scopeKey.trim().toUpperCase() || null;
  }
  if (scope === 'issue') {
    const prefix = scopeKey.trim().split('-')[0];
    return prefix ? prefix.toUpperCase() : null;
  }
  return null;
}

async function assertCanManageBudgetScope(
  deps: FullAppDependencies,
  ctx: ResolverContext,
  budgetScope: BudgetScope,
  budgetScopeKey: string
): Promise<void> {
  const targetProjectKey = budgetTargetProjectKey(budgetScope, budgetScopeKey);
  const { role, allowedProjects } = await resolveRoleAndScope(deps, ctx, targetProjectKey);
  if (!canManageBudget(role, budgetScope, targetProjectKey, allowedProjects)) {
    const required: Role[] =
      budgetScope === 'project' || budgetScope === 'issue' ? ['Admin', 'Manager'] : ['Admin'];
    assertRole(
      'Member',
      required,
      `Forbidden: ${role} Role cannot manage ${budgetScope} Budgets${targetProjectKey ? ` for Project ${targetProjectKey}` : ''}.`
    );
  }
}

/**
 * Builds both directly testable resolver handler functions and a wired Forge Resolver instance.
 */
export function createResolvers(deps: FullAppDependencies) {
  const handlers = {
    getAppBootstrap: async (req: ForgeResolverRequest): Promise<AppBootstrapData> => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      return {
        cloudId: ctx.cloudId,
        accountId: ctx.accountId,
        actorName: ctx.actorName,
        role,
        moduleType: req.context?.extension?.type ?? req.context?.moduleKey ?? 'jira:issuePanel',
        issueKey: ctx.issueKey ?? null,
        projectKey: ctx.projectKey ?? null,
      };
    },

    getIssuePanelData: async (
      req: ForgeResolverRequest<{ issueKey?: string; projectKey?: string }>
    ) => {
      const ctx = await resolveActorContext(deps, req);
      const issueKey = req.payload?.issueKey ?? ctx.issueKey;
      const projectKey =
        req.payload?.projectKey ?? ctx.projectKey ?? (issueKey ? issueKey.split('-')[0] : '');
      if (!issueKey) {
        throw new Error('issueKey is required to load Issue Panel data.');
      }
      return getIssuePanelData(deps, ctx, issueKey, projectKey);
    },

    startAgentRun: async (req: ForgeResolverRequest<RunStartInput>) => {
      const ctx = await resolveActorContext(deps, req);
      const payload = req.payload;
      return startAgentRun(deps, ctx, {
        ...payload,
        issueKey: payload.issueKey || ctx.issueKey || '',
        projectKey:
          payload.projectKey ||
          ctx.projectKey ||
          (payload.issueKey ? payload.issueKey.split('-')[0] : ''),
      });
    },

    getAgentRunStatus: async (req: ForgeResolverRequest<{ runId: string }>) => {
      const ctx = await resolveActorContext(deps, req);
      if (!req.payload?.runId) {
        throw new Error('runId is required.');
      }
      return getAgentRunStatus(deps, ctx, req.payload.runId);
    },

    listBudgets: async (req: ForgeResolverRequest<ListBudgetsFilter | undefined>) => {
      const ctx = await resolveActorContext(deps, req);
      return listBudgets(deps.db, ctx.cloudId, req.payload ?? {});
    },

    listBudgetStatuses: async (req: ForgeResolverRequest<ListBudgetsFilter | undefined>) => {
      const ctx = await resolveActorContext(deps, req);
      const nowIso = deps.now ? deps.now().toISOString() : undefined;
      return listBudgetStatuses(deps.db, ctx.cloudId, req.payload ?? {}, nowIso);
    },

    createBudget: async (req: ForgeResolverRequest<CreateBudgetInput>) => {
      const ctx = await resolveActorContext(deps, req);
      await assertCanManageBudgetScope(
        deps,
        ctx,
        req.payload.scope,
        req.payload.scopeKey ?? ''
      );
      return createBudget(deps.db, ctx, req.payload, {
        now: deps.now,
        idFactory: deps.idFactory,
      });
    },

    updateBudget: async (
      req: ForgeResolverRequest<{ id: string; patch: UpdateBudgetPatch }>
    ) => {
      const ctx = await resolveActorContext(deps, req);
      if (!req.payload?.id) {
        throw new Error('Budget id is required.');
      }
      const existing = await getBudgetById(deps.db, ctx.cloudId, req.payload.id);
      if (existing) {
        await assertCanManageBudgetScope(deps, ctx, existing.scope, existing.scopeKey);
      } else {
        const role = await resolveUserRole(
          deps.db,
          deps.jira,
          ctx.cloudId,
          ctx.accountId,
          ctx.projectKey
        );
        assertRole(role, ['Admin', 'Manager'], 'Forbidden: Members cannot update Budgets.');
      }
      return updateBudget(deps.db, ctx, req.payload.id, req.payload.patch ?? {}, {
        now: deps.now,
      });
    },

    deactivateBudget: async (req: ForgeResolverRequest<{ id: string }>) => {
      const ctx = await resolveActorContext(deps, req);
      if (!req.payload?.id) {
        throw new Error('Budget id is required.');
      }
      const existing = await getBudgetById(deps.db, ctx.cloudId, req.payload.id);
      if (existing) {
        await assertCanManageBudgetScope(deps, ctx, existing.scope, existing.scopeKey);
      } else {
        const role = await resolveUserRole(
          deps.db,
          deps.jira,
          ctx.cloudId,
          ctx.accountId,
          ctx.projectKey
        );
        assertRole(role, ['Admin', 'Manager'], 'Forbidden: Members cannot deactivate Budgets.');
      }
      return deactivateBudget(deps.db, ctx, req.payload.id, {
        now: deps.now,
      });
    },

    // --- Ticket 04: Dashboards, Trends & Employee Rankings ---
    getAnalyticsSummary: async (req: ForgeResolverRequest<AnalyticsFilter | undefined>) => {
      const ctx = await resolveActorContext(deps, req);
      const filter = req.payload ?? {};
      const { scope } = await resolveRoleAndScope(deps, ctx, filter.projectKey);
      const nowIso = deps.now ? deps.now().toISOString() : undefined;
      return getAnalyticsSummary(deps.db, ctx.cloudId, filter, scope, { nowIso });
    },

    getTaskSpendTable: async (req: ForgeResolverRequest<AnalyticsFilter | undefined>) => {
      const ctx = await resolveActorContext(deps, req);
      const filter = req.payload ?? {};
      const { scope } = await resolveRoleAndScope(deps, ctx, filter.projectKey);
      return getTaskSpendTable(deps.db, ctx.cloudId, filter, scope);
    },

    getEmployeeRankings: async (req: ForgeResolverRequest<AnalyticsFilter | undefined>) => {
      const ctx = await resolveActorContext(deps, req);
      const filter = req.payload ?? {};
      const { scope } = await resolveRoleAndScope(deps, ctx, filter.projectKey);
      const nowIso = deps.now ? deps.now().toISOString() : undefined;
      return getEmployeeRankings(deps.db, ctx.cloudId, filter, scope, { nowIso });
    },

    // --- Ticket 05: Governance, Roles, Pricing & Audit Events ---
    getGatewayHealth: async (req: ForgeResolverRequest) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can inspect gateway health status.');
      return getGatewayHealth(deps.remoteClient);
    },

    listAllPricingSnapshots: async (req: ForgeResolverRequest) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can inspect all Pricing Snapshots.');
      return listAllPricingSnapshots(deps.db);
    },

    createPricingSnapshotVersion: async (
      req: ForgeResolverRequest<CreatePricingSnapshotInput>
    ) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can publish Pricing Snapshots.');
      return createNewPricingSnapshotVersion(deps.db, ctx, req.payload, {
        now: deps.now,
        idFactory: deps.idFactory,
      });
    },

    listRoleOverrides: async (req: ForgeResolverRequest) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can list Role overrides.');
      return listRoleOverrides(deps.db, ctx.cloudId);
    },

    setRoleOverride: async (req: ForgeResolverRequest<SetRoleOverrideInput>) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can configure Role overrides.');
      return setRoleOverride(deps.db, ctx, req.payload, { now: deps.now });
    },

    removeRoleOverride: async (req: ForgeResolverRequest<{ accountId: string }>) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can remove Role overrides.');
      return removeRoleOverride(deps.db, ctx, req.payload?.accountId ?? '', { now: deps.now });
    },

    listProjectWorkspaces: async (req: ForgeResolverRequest) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can view project workspace paths.');
      return listProjectWorkspaces(deps.db, ctx.cloudId);
    },

    setProjectWorkspace: async (req: ForgeResolverRequest<SetProjectWorkspaceInput>) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can update project workspace paths.');
      return setProjectWorkspace(deps.db, ctx, req.payload, { now: deps.now });
    },

    removeProjectWorkspace: async (req: ForgeResolverRequest<{ projectKey: string }>) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can remove project workspace paths.');
      return removeProjectWorkspace(deps.db, ctx, req.payload?.projectKey ?? '', {
        now: deps.now,
      });
    },

    listAuditEvents: async (req: ForgeResolverRequest<AuditLogQueryFilter | undefined>) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can view org-wide Audit Events.');
      return queryAuditEvents(deps.db, {
        ...(req.payload ?? {}),
        cloudId: ctx.cloudId,
      });
    },

    // --- Demo dataset helpers (Admin only) ---
    seedDemoData: async (req: ForgeResolverRequest) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can load demo data.');
      return seedDemoData(deps.db, ctx, { now: deps.now });
    },

    clearDemoData: async (req: ForgeResolverRequest) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      assertRole(role, ['Admin'], 'Forbidden: only Admins can clear demo data.');
      await clearDemoData(deps.db, ctx);
      return { cleared: true };
    },

    // --- Ticket 06: On-Demand Confluence Spend Reports ---
    listConfluenceSpaces: async (req: ForgeResolverRequest) => {
      const ctx = await resolveActorContext(deps, req);
      const role = await resolveUserRole(
        deps.db,
        deps.jira,
        ctx.cloudId,
        ctx.accountId,
        ctx.projectKey
      );
      return listConfluenceSpaces(deps.confluence, role);
    },

    publishSpendReport: async (req: ForgeResolverRequest<SpendReportRequest>) => {
      const ctx = await resolveActorContext(deps, req);
      const request = req.payload;
      const { role, allowedProjects } = await resolveRoleAndScope(
        deps,
        ctx,
        request?.projectKey ?? null
      );
      return publishSpendReport(
        {
          db: deps.db,
          confluence: deps.confluence,
          now: deps.now,
        },
        ctx,
        role,
        request,
        allowedProjects
      );
    },
  };

  const resolver = new Resolver();
  resolver.define('getAppBootstrap', (req) => handlers.getAppBootstrap(req as ForgeResolverRequest));
  resolver.define('getIssuePanelData', (req) =>
    handlers.getIssuePanelData(req as ForgeResolverRequest<{ issueKey?: string; projectKey?: string }>)
  );
  resolver.define('startAgentRun', (req) =>
    handlers.startAgentRun(req as ForgeResolverRequest<RunStartInput>)
  );
  resolver.define('getAgentRunStatus', (req) =>
    handlers.getAgentRunStatus(req as ForgeResolverRequest<{ runId: string }>)
  );
  resolver.define('listBudgets', (req) =>
    handlers.listBudgets(req as ForgeResolverRequest<ListBudgetsFilter | undefined>)
  );
  resolver.define('listBudgetStatuses', (req) =>
    handlers.listBudgetStatuses(req as ForgeResolverRequest<ListBudgetsFilter | undefined>)
  );
  resolver.define('createBudget', (req) =>
    handlers.createBudget(req as ForgeResolverRequest<CreateBudgetInput>)
  );
  resolver.define('updateBudget', (req) =>
    handlers.updateBudget(req as ForgeResolverRequest<{ id: string; patch: UpdateBudgetPatch }>)
  );
  resolver.define('deactivateBudget', (req) =>
    handlers.deactivateBudget(req as ForgeResolverRequest<{ id: string }>)
  );
  resolver.define('getAnalyticsSummary', (req) =>
    handlers.getAnalyticsSummary(req as ForgeResolverRequest<AnalyticsFilter | undefined>)
  );
  resolver.define('getTaskSpendTable', (req) =>
    handlers.getTaskSpendTable(req as ForgeResolverRequest<AnalyticsFilter | undefined>)
  );
  resolver.define('getEmployeeRankings', (req) =>
    handlers.getEmployeeRankings(req as ForgeResolverRequest<AnalyticsFilter | undefined>)
  );
  resolver.define('getGatewayHealth', (req) =>
    handlers.getGatewayHealth(req as ForgeResolverRequest)
  );
  resolver.define('listAllPricingSnapshots', (req) =>
    handlers.listAllPricingSnapshots(req as ForgeResolverRequest)
  );
  resolver.define('createPricingSnapshotVersion', (req) =>
    handlers.createPricingSnapshotVersion(req as ForgeResolverRequest<CreatePricingSnapshotInput>)
  );
  resolver.define('listRoleOverrides', (req) =>
    handlers.listRoleOverrides(req as ForgeResolverRequest)
  );
  resolver.define('setRoleOverride', (req) =>
    handlers.setRoleOverride(req as ForgeResolverRequest<SetRoleOverrideInput>)
  );
  resolver.define('removeRoleOverride', (req) =>
    handlers.removeRoleOverride(req as ForgeResolverRequest<{ accountId: string }>)
  );
  resolver.define('listProjectWorkspaces', (req) =>
    handlers.listProjectWorkspaces(req as ForgeResolverRequest)
  );
  resolver.define('setProjectWorkspace', (req) =>
    handlers.setProjectWorkspace(req as ForgeResolverRequest<SetProjectWorkspaceInput>)
  );
  resolver.define('removeProjectWorkspace', (req) =>
    handlers.removeProjectWorkspace(req as ForgeResolverRequest<{ projectKey: string }>)
  );
  resolver.define('listAuditEvents', (req) =>
    handlers.listAuditEvents(req as ForgeResolverRequest<AuditLogQueryFilter | undefined>)
  );
  resolver.define('listConfluenceSpaces', (req) =>
    handlers.listConfluenceSpaces(req as ForgeResolverRequest)
  );
  resolver.define('seedDemoData', (req) => handlers.seedDemoData(req as ForgeResolverRequest));
  resolver.define('clearDemoData', (req) => handlers.clearDemoData(req as ForgeResolverRequest));
  resolver.define('publishSpendReport', (req) =>
    handlers.publishSpendReport(req as ForgeResolverRequest<SpendReportRequest>)
  );

  return {
    handlers,
    definitions: resolver.getDefinitions(),
  };
}

let cachedDefinitions: ReturnType<typeof createResolvers>['definitions'] | null = null;

function getDefaultDefinitions() {
  if (!cachedDefinitions) {
    const deps: FullAppDependencies = {
      db: createForgeSqlExecutor(),
      jira: createForgeJiraClient(),
      remoteClient: createForgeRemoteClient(),
      confluence: createForgeConfluenceClient(),
    };
    cachedDefinitions = createResolvers(deps).definitions;
  }
  return cachedDefinitions;
}

export const resolverHandler = (req: unknown, context: unknown) => {
  const defs = getDefaultDefinitions() as (req: unknown, context: unknown) => unknown;
  return defs(req, context);
};
