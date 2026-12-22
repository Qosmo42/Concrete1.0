import { describe, expect, it } from 'vitest';
import { createMemorySql } from '../../src/db/memorySql';
import { ensureSchema } from '../../src/db/migrations';
import { listAuditEvents, recordAuditEvent } from '../../src/services/auditService';
import type { JiraClient } from '../../src/services/jiraClient';
import { getActivePricingSnapshot } from '../../src/services/pricingService';
import {
  AuthorizationError,
  assertRole,
  canManageBudget,
  getAdministeredProjects,
  listRoleOverrides,
  removeRoleOverride,
  resolveUserRole,
  setRoleOverride,
} from '../../src/services/roleService';
import {
  createNewPricingSnapshotVersion,
  getDefaultConfluenceSpace,
  getGatewayHealth,
  getProjectWorkspacePath,
  listAllPricingSnapshots,
  listProjectWorkspaces,
  queryAuditEvents,
  removeProjectWorkspace,
  setDefaultConfluenceSpace,
  setProjectWorkspace,
} from '../../src/services/settingsService';

function createFakeJira(
  permissionsByProject: Record<string, Record<string, boolean>> | Record<string, boolean>
): JiraClient {
  return {
    async getIssueContext(issueKey) {
      return {
        issueKey,
        projectKey: issueKey.split('-')[0] ?? 'PLAT',
        summary: 'Test issue',
        description: '',
        comments: [],
      };
    },
    async postIssueComment() {
      return { commentId: 'c-1' };
    },
    async getCurrentUserPermissions(projectKey?: string) {
      if (projectKey && typeof permissionsByProject[projectKey] === 'object') {
        return { permissions: permissionsByProject[projectKey] as Record<string, boolean> };
      }
      return { permissions: permissionsByProject as Record<string, boolean> };
    },
    async getUserProfile(accountId: string) {
      return { accountId, displayName: `User ${accountId}` };
    },
  };
}

const adminCtx = {
  cloudId: 'cloud-1',
  accountId: 'acc-admin',
  actorName: 'Ada Admin',
};

describe('Ticket 05: Roles, Pricing Snapshots & Audit Log Governance', () => {
  it('resolves Jira Site Admin -> Admin, Project Admin -> Manager, default -> Member', async () => {
    const db = createMemorySql();

    const siteAdminJira = createFakeJira({ ADMINISTER: true, ADMINISTER_PROJECTS: true });
    expect(await resolveUserRole(db, siteAdminJira, 'cloud-1', 'acc-1', 'PLAT')).toBe('Admin');

    const projAdminJira = createFakeJira({ ADMINISTER: false, ADMINISTER_PROJECTS: true });
    expect(await resolveUserRole(db, projAdminJira, 'cloud-1', 'acc-2', 'PLAT')).toBe('Manager');

    const memberJira = createFakeJira({ ADMINISTER: false, ADMINISTER_PROJECTS: false });
    expect(await resolveUserRole(db, memberJira, 'cloud-1', 'acc-3', 'PLAT')).toBe('Member');

    const failingJira: JiraClient = {
      ...memberJira,
      async getCurrentUserPermissions() {
        throw new Error('Jira 503');
      },
    };
    expect(await resolveUserRole(db, failingJira, 'cloud-1', 'acc-4', 'PLAT')).toBe('Member');
  });

  it('honors RoleOverride over Jira permissions and logs role.override_set and role.override_removed', async () => {
    const db = createMemorySql();
    const memberJira = createFakeJira({ ADMINISTER: false, ADMINISTER_PROJECTS: false });

    const saved = await setRoleOverride(
      db,
      adminCtx,
      { accountId: 'acc-grace', displayName: 'Grace Hopper', role: 'Admin' },
      { now: () => new Date('2026-04-10T10:00:00.000Z') }
    );
    expect(saved.role).toBe('Admin');
    expect(saved.displayName).toBe('Grace Hopper');

    // Override wins over Jira permissions returning false for everything.
    expect(await resolveUserRole(db, memberJira, 'cloud-1', 'acc-grace', 'PLAT')).toBe('Admin');
    expect(await listRoleOverrides(db, 'cloud-1')).toHaveLength(1);

    // Update existing override to Manager
    await setRoleOverride(
      db,
      adminCtx,
      { accountId: 'acc-grace', role: 'Manager' },
      { now: () => new Date('2026-04-10T10:05:00.000Z') }
    );
    expect(await resolveUserRole(db, memberJira, 'cloud-1', 'acc-grace', 'PLAT')).toBe('Manager');
    expect(await listRoleOverrides(db, 'cloud-1')).toHaveLength(1);

    const removed = await removeRoleOverride(db, adminCtx, 'acc-grace', {
      now: () => new Date('2026-04-10T10:10:00.000Z'),
    });
    expect(removed).toBe(true);
    expect(await removeRoleOverride(db, adminCtx, 'acc-grace')).toBe(false);
    expect(await resolveUserRole(db, memberJira, 'cloud-1', 'acc-grace', 'PLAT')).toBe('Member');

    const events = await listAuditEvents(db, { cloudId: 'cloud-1' });
    const types = events.map((e) => e.eventType);
    expect(types).toContain('role.override_set');
    expect(types).toContain('role.override_removed');
    expect(events.filter((e) => e.eventType === 'role.override_set')).toHaveLength(2);
  });

  it('enforces assertRole and canManageBudget boundaries accurately', async () => {
    expect(() => assertRole('Admin', ['Admin'])).not.toThrow();
    expect(() => assertRole('Manager', ['Admin', 'Manager'])).not.toThrow();

    try {
      assertRole('Member', ['Admin']);
      expect.unreachable('Expected AuthorizationError');
    } catch (err) {
      expect(err).toBeInstanceOf(AuthorizationError);
      const authErr = err as AuthorizationError;
      expect(authErr.code).toBe('FORBIDDEN');
      expect(authErr.statusCode).toBe(403);
      expect(authErr.actualRole).toBe('Member');
      expect(authErr.requiredRoles).toEqual(['Admin']);
    }

    // Admin manages all 4 scopes
    expect(canManageBudget('Admin', 'issue', 'PLAT')).toBe(true);
    expect(canManageBudget('Admin', 'employee', null)).toBe(true);
    expect(canManageBudget('Admin', 'agent', null)).toBe(true);
    expect(canManageBudget('Admin', 'project', 'PLAT')).toBe(true);

    // Manager manages project & issue only within administered projects when provided
    expect(canManageBudget('Manager', 'project', 'PLAT', ['PLAT'])).toBe(true);
    expect(canManageBudget('Manager', 'issue', 'PLAT', ['PLAT'])).toBe(true);
    expect(canManageBudget('Manager', 'project', 'FIN', ['PLAT'])).toBe(false);
    expect(canManageBudget('Manager', 'issue', 'FIN', ['PLAT'])).toBe(false);
    expect(canManageBudget('Manager', 'employee', 'PLAT', ['PLAT'])).toBe(false);
    expect(canManageBudget('Manager', 'agent', 'PLAT', ['PLAT'])).toBe(false);

    // Member cannot manage any budget
    expect(canManageBudget('Member', 'issue', 'PLAT', ['PLAT'])).toBe(false);
    expect(canManageBudget('Member', 'project', 'PLAT', ['PLAT'])).toBe(false);
    expect(canManageBudget('Member', 'employee', null)).toBe(false);
    expect(canManageBudget('Member', 'agent', null)).toBe(false);

    // getAdministeredProjects helper
    const db = createMemorySql();
    const scopedJira = createFakeJira({
      PLAT: { ADMINISTER_PROJECTS: true },
      FIN: { ADMINISTER_PROJECTS: false },
    });
    expect(
      await getAdministeredProjects(db, scopedJira, 'cloud-1', 'acc-mgr', ['PLAT', 'FIN'])
    ).toEqual(['PLAT']);
    expect(await getAdministeredProjects(db, scopedJira, 'cloud-1', 'acc-mgr')).toEqual([]);
  });

  it('versions Pricing Snapshots, archives previous version, logs pricing.updated, and preserves historical Spend Entries', async () => {
    const db = createMemorySql();
    await ensureSchema(db);

    const v1 = await getActivePricingSnapshot(db, 'gemini/gemini-2.5-flash');
    expect(v1).not.toBeNull();
    expect(v1!.version).toBe(1);

    // Record a historical Spend Entry referencing v1
    await db.execute(
      `INSERT INTO spend_entries (id, run_id, cloud_id, account_id, actor_name, project_key, issue_key, agent, backing_model, input_tokens, output_tokens, cached_tokens, cost_usd, cost_basis, pricing_snapshot_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'se-1',
        'run-1',
        'cloud-1',
        'acc-ada',
        'Ada Admin',
        'PLAT',
        'PLAT-1',
        'claude',
        'gemini/gemini-2.5-flash',
        100000,
        50000,
        0,
        0.045,
        'estimated',
        v1!.id,
        '2026-04-01T00:00:00.000Z',
      ]
    );

    const v2 = await createNewPricingSnapshotVersion(
      db,
      adminCtx,
      {
        backingModel: 'gemini/gemini-2.5-flash',
        inputPerMillionUsd: 0.25,
        outputPerMillionUsd: 1.0,
        cachedPerMillionUsd: 0.05,
      },
      {
        now: () => new Date('2026-04-12T08:00:00.000Z'),
        idFactory: () => 'abcd1234-0000-0000-0000-000000000000',
      }
    );

    expect(v2.version).toBe(2);
    expect(v2.isActive).toBe(true);
    expect(v2.inputPerMillionUsd).toBe(0.25);

    const activeNow = await getActivePricingSnapshot(db, 'gemini/gemini-2.5-flash');
    expect(activeNow?.id).toBe(v2.id);

    const all = await listAllPricingSnapshots(db);
    const flashVersions = all.filter((s) => s.backingModel === 'gemini/gemini-2.5-flash');
    expect(flashVersions).toHaveLength(2);
    expect(flashVersions.find((s) => s.version === 1)?.isActive).toBe(false);
    expect(flashVersions.find((s) => s.version === 2)?.isActive).toBe(true);

    // Historical Spend Entry must remain untouched
    const spendRows = await db.execute<{ cost_usd: number; pricing_snapshot_id: string }>(
      'SELECT cost_usd, pricing_snapshot_id FROM spend_entries WHERE id = ?',
      ['se-1']
    );
    expect(spendRows).toEqual([{ cost_usd: 0.045, pricing_snapshot_id: v1!.id }]);

    // Rejects negative rates
    await expect(
      createNewPricingSnapshotVersion(db, adminCtx, {
        backingModel: 'gemini/gemini-2.5-flash',
        inputPerMillionUsd: -0.1,
        outputPerMillionUsd: 1,
        cachedPerMillionUsd: 0,
      })
    ).rejects.toThrow(/non-negative/i);

    const auditEvents = await listAuditEvents(db, { cloudId: 'cloud-1', eventType: 'pricing.updated' });
    expect(auditEvents).toHaveLength(1);
    expect(JSON.parse(auditEvents[0].metadataJson)).toMatchObject({
      backingModel: 'gemini/gemini-2.5-flash',
      version: 2,
      previousVersion: 1,
    });
  });

  it('supports per-project workspace path CRUD and default Confluence Space with settings.updated Audit Events', async () => {
    const db = createMemorySql();

    expect(await getProjectWorkspacePath(db, 'cloud-1', 'PLAT')).toBeNull();

    const created = await setProjectWorkspace(
      db,
      adminCtx,
      { projectKey: 'plat', repoPath: '/repos/platform' },
      { now: () => new Date('2026-04-12T09:00:00.000Z') }
    );
    expect(created.projectKey).toBe('PLAT');
    expect(await getProjectWorkspacePath(db, 'cloud-1', 'PLAT')).toBe('/repos/platform');

    await setProjectWorkspace(
      db,
      adminCtx,
      { projectKey: 'PLAT', repoPath: '/repos/platform-v2' },
      { now: () => new Date('2026-04-12T09:05:00.000Z') }
    );
    expect(await getProjectWorkspacePath(db, 'cloud-1', 'PLAT')).toBe('/repos/platform-v2');
    expect(await listProjectWorkspaces(db, 'cloud-1')).toHaveLength(1);

    expect(await getDefaultConfluenceSpace(db, 'cloud-1')).toBeNull();
    await setDefaultConfluenceSpace(db, adminCtx, 'ENG-SPACE', {
      now: () => new Date('2026-04-12T09:10:00.000Z'),
    });
    expect(await getDefaultConfluenceSpace(db, 'cloud-1')).toBe('ENG-SPACE');

    expect(await removeProjectWorkspace(db, adminCtx, 'PLAT')).toBe(true);
    expect(await getProjectWorkspacePath(db, 'cloud-1', 'PLAT')).toBeNull();

    const settingsEvents = await listAuditEvents(db, {
      cloudId: 'cloud-1',
      eventType: 'settings.updated',
    });
    expect(settingsEvents).toHaveLength(4);
  });

  it('returns safe boolean-only gateway health without exposing secrets', async () => {
    const fallback = await getGatewayHealth();
    expect(fallback.reachable).toBe(false);
    expect(fallback.status).toBe('unavailable');
    expect(fallback.litellmConfigured).toBe(false);

    const healthy = await getGatewayHealth({
      async getHealth() {
        return {
          status: 'ok',
          litellmConfigured: true,
          geminiConfigured: true,
          anthropicConfigured: false,
          openaiConfigured: true,
          // Simulate accidental secret leak — must be stripped
          ...({ apiKey: 'sk-super-secret' } as Record<string, unknown>),
        };
      },
    });
    expect(healthy.reachable).toBe(true);
    expect(healthy.litellmConfigured).toBe(true);
    expect(healthy.geminiConfigured).toBe(true);
    expect(healthy.anthropicConfigured).toBe(false);
    expect(healthy.openaiConfigured).toBe(true);
    expect(JSON.stringify(healthy)).not.toContain('sk-super-secret');
  });

  it('filters Audit Events accurately by actor, eventType, date range, projectKey, and issueKey', async () => {
    const db = createMemorySql();
    await ensureSchema(db);

    await recordAuditEvent(db, {
      cloudId: 'cloud-1',
      actorAccountId: 'acc-ada',
      actorName: 'Ada Lovelace',
      eventType: 'run.started',
      projectKey: 'PLAT',
      issueKey: 'PLAT-10',
      summary: 'Started run on PLAT-10',
      createdAt: '2026-04-01T10:00:00.000Z',
    });
    await recordAuditEvent(db, {
      cloudId: 'cloud-1',
      actorAccountId: 'acc-ada',
      actorName: 'Ada Lovelace',
      eventType: 'run.completed',
      projectKey: 'PLAT',
      issueKey: 'PLAT-10',
      summary: 'Completed run on PLAT-10',
      createdAt: '2026-04-05T12:00:00.000Z',
    });
    await recordAuditEvent(db, {
      cloudId: 'cloud-1',
      actorAccountId: 'acc-grace',
      actorName: 'Grace Hopper',
      eventType: 'budget.created',
      projectKey: 'FIN',
      issueKey: null,
      summary: 'Created FIN budget',
      createdAt: '2026-04-10T15:00:00.000Z',
    });

    // Core listAuditEvents filters
    expect(await listAuditEvents(db, { cloudId: 'cloud-1', actorAccountId: 'acc-grace' })).toHaveLength(1);
    expect(await listAuditEvents(db, { cloudId: 'cloud-1', eventType: 'run.started' })).toHaveLength(1);
    expect(await listAuditEvents(db, { cloudId: 'cloud-1', projectKey: 'PLAT' })).toHaveLength(2);
    expect(await listAuditEvents(db, { cloudId: 'cloud-1', issueKey: 'PLAT-10' })).toHaveLength(2);

    // Extended queryAuditEvents filters (including actor text, wildcard eventType, date range)
    expect(await queryAuditEvents(db, { cloudId: 'cloud-1', actor: 'hopper' })).toHaveLength(1);
    expect(await queryAuditEvents(db, { cloudId: 'cloud-1', eventType: 'run.*' })).toHaveLength(2);
    expect(
      await queryAuditEvents(db, {
        cloudId: 'cloud-1',
        startDate: '2026-04-04',
        endDate: '2026-04-09',
      })
    ).toHaveLength(1);
    expect(
      await queryAuditEvents(db, {
        cloudId: 'cloud-1',
        actor: 'ada',
        eventType: 'run.completed',
        projectKey: 'PLAT',
        issueKey: 'PLAT-10',
        startDate: '2026-04-01',
        endDate: '2026-04-06',
      })
    ).toHaveLength(1);
  });
});
