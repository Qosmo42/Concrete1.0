import { ensureSchema } from '../db/migrations';
import type { SqlExecutor } from '../db/sqlClient';
import type { BudgetScope, Role, RoleOverride } from '../shared/types';
import { recordAuditEvent } from './auditService';
import type { JiraClient } from './jiraClient';

const VALID_ROLES: readonly Role[] = ['Admin', 'Manager', 'Member'];

export interface RoleActorContext {
  cloudId: string;
  accountId: string;
  actorName: string;
}

export interface SetRoleOverrideInput {
  accountId: string;
  displayName?: string;
  role: Role;
}

interface AppSettingRow {
  setting_key: string;
  cloud_id: string;
  setting_value: string;
  updated_by: string;
  updated_at: string;
}

/**
 * Structured 403 error thrown when a user lacks the required Role.
 */
export class AuthorizationError extends Error {
  readonly code = 'FORBIDDEN' as const;
  readonly statusCode = 403 as const;
  readonly actualRole: Role;
  readonly requiredRoles: Role[];

  constructor(actualRole: Role, requiredRoles: Role[], message?: string) {
    const requiredText = requiredRoles.join(' or ');
    super(message ?? `Forbidden: requires ${requiredText} Role (current Role: ${actualRole}).`);
    this.name = 'AuthorizationError';
    this.actualRole = actualRole;
    this.requiredRoles = [...requiredRoles];
  }
}

export function isValidRole(value: unknown): value is Role {
  return typeof value === 'string' && (VALID_ROLES as readonly string[]).includes(value);
}

export function roleOverrideSettingKey(cloudId: string, accountId: string): string {
  return `role_override:${cloudId}:${accountId}`;
}

function parseRoleOverrideRow(row: AppSettingRow): RoleOverride | null {
  try {
    const parsed = JSON.parse(row.setting_value) as Partial<RoleOverride>;
    if (!parsed || typeof parsed.accountId !== 'string' || !isValidRole(parsed.role)) {
      return null;
    }
    return {
      accountId: parsed.accountId,
      displayName: typeof parsed.displayName === 'string' && parsed.displayName.trim()
        ? parsed.displayName.trim()
        : undefined,
      role: parsed.role,
      updatedBy: String(parsed.updatedBy ?? row.updated_by),
      updatedAt: String(parsed.updatedAt ?? row.updated_at),
    };
  } catch {
    return null;
  }
}

/**
 * Looks up an explicit Role override for a user in a Jira tenant.
 */
export async function getRoleOverride(
  db: SqlExecutor,
  cloudId: string,
  accountId: string
): Promise<RoleOverride | null> {
  await ensureSchema(db);
  const key = roleOverrideSettingKey(cloudId, accountId);
  const rows = await db.execute<AppSettingRow>(
    `SELECT setting_key, cloud_id, setting_value, updated_by, updated_at
     FROM app_settings
     WHERE setting_key = ? AND cloud_id = ?
     LIMIT 1`,
    [key, cloudId]
  );
  if (rows.length === 0) return null;
  return parseRoleOverrideRow(rows[0]);
}

/**
 * Resolves a user's effective Role:
 * 1. Explicit RoleOverride in `app_settings` takes precedence.
 * 2. Jira Site/Org Admin (`ADMINISTER`) -> `'Admin'`.
 * 3. Jira Project Admin (`ADMINISTER_PROJECTS`) -> `'Manager'`.
 * 4. Otherwise (or on permission lookup error) -> `'Member'`.
 */
export async function resolveUserRole(
  db: SqlExecutor,
  jiraClient: JiraClient,
  cloudId: string,
  accountId: string,
  projectKey?: string
): Promise<Role> {
  const override = await getRoleOverride(db, cloudId, accountId);
  if (override) {
    return override.role;
  }

  try {
    const perms = await jiraClient.getCurrentUserPermissions(projectKey);
    if (perms.permissions.ADMINISTER) {
      return 'Admin';
    }
    if (perms.permissions.ADMINISTER_PROJECTS) {
      return 'Manager';
    }
  } catch {
    return 'Member';
  }

  return 'Member';
}

interface OptionalProjectAwareJiraClient extends JiraClient {
  getAdministeredProjects?: () => Promise<string[]>;
}

/**
 * Returns the list of Jira Project keys administered by a user for Manager scoping.
 * Checks `candidateProjectKeys` when provided, or an optional `getAdministeredProjects()`
 * hook on the Jira client; falls back safely to `[]` if unavailable.
 */
export async function getAdministeredProjects(
  db: SqlExecutor,
  jiraClient: JiraClient,
  cloudId: string,
  accountId: string,
  candidateProjectKeys?: string[]
): Promise<string[]> {
  try {
    const override = await getRoleOverride(db, cloudId, accountId);
    if (candidateProjectKeys && candidateProjectKeys.length > 0) {
      const uniqueKeys = Array.from(
        new Set(candidateProjectKeys.map((k) => k.trim()).filter((k) => k.length > 0))
      );
      if (override?.role === 'Admin') {
        return uniqueKeys;
      }
      if (override?.role === 'Member') {
        return [];
      }
      const allowed: string[] = [];
      for (const projectKey of uniqueKeys) {
        const perms = await jiraClient.getCurrentUserPermissions(projectKey);
        if (perms.permissions.ADMINISTER || perms.permissions.ADMINISTER_PROJECTS) {
          allowed.push(projectKey);
        }
      }
      return allowed;
    }

    const extended = jiraClient as OptionalProjectAwareJiraClient;
    if (typeof extended.getAdministeredProjects === 'function') {
      const projects = await extended.getAdministeredProjects();
      return Array.isArray(projects)
        ? Array.from(new Set(projects.map((p) => String(p).trim()).filter(Boolean)))
        : [];
    }

    return [];
  } catch {
    return [];
  }
}

/**
 * Throws a structured AuthorizationError (403 / FORBIDDEN) if actualRole is not allowed.
 */
export function assertRole(actualRole: Role, required: Role[], message?: string): void {
  if (!required.includes(actualRole)) {
    throw new AuthorizationError(actualRole, required, message);
  }
}

/**
 * Determines whether a Role can create, update, or deactivate a Budget for a given scope/project.
 * - Admin: all 4 scopes (issue, employee, agent, project).
 * - Manager: project and issue scopes only (restricted to allowedProjects when provided).
 * - Member: none.
 */
export function canManageBudget(
  role: Role,
  scope: BudgetScope,
  projectKey?: string | null,
  allowedProjects?: string[]
): boolean {
  if (role === 'Admin') {
    return true;
  }
  if (role === 'Manager') {
    if (scope !== 'project' && scope !== 'issue') {
      return false;
    }
    if (allowedProjects !== undefined) {
      if (!projectKey) return false;
      return allowedProjects.includes(projectKey);
    }
    return true;
  }
  return false;
}

/**
 * Lists all Role overrides configured for a Jira tenant.
 */
export async function listRoleOverrides(
  db: SqlExecutor,
  cloudId: string
): Promise<RoleOverride[]> {
  await ensureSchema(db);
  const prefix = `role_override:${cloudId}:%`;
  const rows = await db.execute<AppSettingRow>(
    `SELECT setting_key, cloud_id, setting_value, updated_by, updated_at
     FROM app_settings
     WHERE cloud_id = ? AND setting_key LIKE ?
     ORDER BY setting_key ASC`,
    [cloudId, prefix]
  );

  const overrides: RoleOverride[] = [];
  for (const row of rows) {
    const parsed = parseRoleOverrideRow(row);
    if (parsed) overrides.push(parsed);
  }
  return overrides.sort((a, b) => a.accountId.localeCompare(b.accountId));
}

/**
 * Creates or updates a Role override and appends a `role.override_set` Audit Event.
 */
export async function setRoleOverride(
  db: SqlExecutor,
  ctx: RoleActorContext,
  input: SetRoleOverrideInput,
  options: { now?: () => Date } = {}
): Promise<RoleOverride> {
  await ensureSchema(db);
  const accountId = (input.accountId ?? '').trim();
  if (!accountId) {
    throw new Error('accountId is required for a Role override.');
  }
  if (!isValidRole(input.role)) {
    throw new Error(`Invalid Role '${String(input.role)}'. Must be Admin, Manager, or Member.`);
  }

  const key = roleOverrideSettingKey(ctx.cloudId, accountId);
  const existing = await getRoleOverride(db, ctx.cloudId, accountId);
  const updatedAt = (options.now ? options.now() : new Date()).toISOString();
  const displayName = input.displayName?.trim() || existing?.displayName || undefined;

  const override: RoleOverride = {
    accountId,
    displayName,
    role: input.role,
    updatedBy: ctx.accountId,
    updatedAt,
  };
  const serialized = JSON.stringify(override);

  if (existing) {
    await db.execute(
      `UPDATE app_settings
       SET setting_value = ?, updated_by = ?, updated_at = ?
       WHERE setting_key = ? AND cloud_id = ?`,
      [serialized, ctx.accountId, updatedAt, key, ctx.cloudId]
    );
  } else {
    await db.execute(
      `INSERT INTO app_settings (setting_key, cloud_id, setting_value, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [key, ctx.cloudId, serialized, ctx.accountId, updatedAt]
    );
  }

  await recordAuditEvent(db, {
    cloudId: ctx.cloudId,
    actorAccountId: ctx.accountId,
    actorName: ctx.actorName,
    eventType: 'role.override_set',
    summary: `Set Role override for ${displayName ?? accountId} to ${override.role}`,
    metadata: {
      targetAccountId: accountId,
      displayName: displayName ?? null,
      role: override.role,
      previousRole: existing?.role ?? null,
    },
    createdAt: updatedAt,
  });

  return override;
}

/**
 * Removes an existing Role override and appends a `role.override_removed` Audit Event.
 * Returns true if an override was deleted, false if none existed.
 */
export async function removeRoleOverride(
  db: SqlExecutor,
  ctx: RoleActorContext,
  accountId: string,
  options: { now?: () => Date } = {}
): Promise<boolean> {
  await ensureSchema(db);
  const targetId = (accountId ?? '').trim();
  if (!targetId) {
    throw new Error('accountId is required to remove a Role override.');
  }

  const existing = await getRoleOverride(db, ctx.cloudId, targetId);
  if (!existing) {
    return false;
  }

  const key = roleOverrideSettingKey(ctx.cloudId, targetId);
  await db.execute(
    `DELETE FROM app_settings WHERE setting_key = ? AND cloud_id = ?`,
    [key, ctx.cloudId]
  );

  const removedAt = (options.now ? options.now() : new Date()).toISOString();
  await recordAuditEvent(db, {
    cloudId: ctx.cloudId,
    actorAccountId: ctx.accountId,
    actorName: ctx.actorName,
    eventType: 'role.override_removed',
    summary: `Removed Role override for ${existing.displayName ?? targetId} (was ${existing.role})`,
    metadata: {
      targetAccountId: targetId,
      displayName: existing.displayName ?? null,
      previousRole: existing.role,
    },
    createdAt: removedAt,
  });

  return true;
}
