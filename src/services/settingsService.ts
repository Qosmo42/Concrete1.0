import { randomUUID } from 'node:crypto';
import { ensureSchema } from '../db/migrations';
import type { SqlExecutor } from '../db/sqlClient';
import type {
  AuditEvent,
  AuditEventType,
  PricingSnapshot,
  ProjectWorkspaceConfig,
} from '../shared/types';
import { recordAuditEvent } from './auditService';
import type { RemoteClient } from './remoteClient';

export interface SettingsActorContext {
  cloudId: string;
  accountId: string;
  actorName: string;
}

export interface CreatePricingSnapshotInput {
  backingModel: string;
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  cachedPerMillionUsd: number;
}

export interface SetProjectWorkspaceInput {
  projectKey: string;
  repoPath: string;
}

export interface GatewayHealthStatus {
  reachable: boolean;
  status: 'ok' | 'degraded' | 'unavailable';
  litellmConfigured: boolean;
  geminiConfigured: boolean;
  anthropicConfigured: boolean;
  openaiConfigured: boolean;
  checkedAt: string;
  message?: string;
}

export interface AuditLogQueryFilter {
  cloudId?: string;
  actor?: string;
  actorAccountId?: string;
  eventType?: AuditEventType | string;
  startDate?: string;
  endDate?: string;
  projectKey?: string;
  issueKey?: string;
  limit?: number;
}

interface PricingSnapshotRow {
  id: string;
  backing_model: string;
  input_per_million_usd: number;
  output_per_million_usd: number;
  cached_per_million_usd: number;
  version: number;
  is_active: number;
  created_by: string;
  created_at: string;
}

interface AppSettingRow {
  setting_key: string;
  cloud_id: string;
  setting_value: string;
  updated_by: string;
  updated_at: string;
}

interface AuditEventRow {
  id: string;
  cloud_id: string;
  actor_account_id: string;
  actor_name: string;
  event_type: string;
  project_key: string | null;
  issue_key: string | null;
  summary: string;
  metadata_json: string;
  created_at: string;
}

function mapPricingSnapshotRow(row: PricingSnapshotRow): PricingSnapshot {
  return {
    id: String(row.id),
    backingModel: String(row.backing_model),
    inputPerMillionUsd: Number(row.input_per_million_usd),
    outputPerMillionUsd: Number(row.output_per_million_usd),
    cachedPerMillionUsd: Number(row.cached_per_million_usd),
    version: Number(row.version),
    isActive: Boolean(Number(row.is_active)),
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
  };
}

function validateNonNegativeRate(value: number, fieldName: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative finite number.`);
  }
}

export function workspaceSettingKey(cloudId: string, projectKey: string): string {
  return `workspace:${cloudId}:${projectKey.trim().toUpperCase()}`;
}

export function confluenceDefaultSpaceSettingKey(cloudId: string): string {
  return `confluence_default_space:${cloudId}`;
}

/**
 * Lists all Pricing Snapshots (both active and archived versions), ordered by Backing Model
 * ascending and version descending.
 */
export async function listAllPricingSnapshots(db: SqlExecutor): Promise<PricingSnapshot[]> {
  await ensureSchema(db);
  const rows = await db.execute<PricingSnapshotRow>(
    `SELECT id, backing_model, input_per_million_usd, output_per_million_usd, cached_per_million_usd, version, is_active, created_by, created_at
     FROM pricing_snapshots
     ORDER BY backing_model ASC, version DESC`
  );
  return rows.map(mapPricingSnapshotRow);
}

/**
 * Publishes a new versioned Pricing Snapshot for a Backing Model, archiving previous active
 * versions without mutating historical Spend Entries. Records a `pricing.updated` Audit Event.
 */
export async function createNewPricingSnapshotVersion(
  db: SqlExecutor,
  ctx: SettingsActorContext,
  input: CreatePricingSnapshotInput,
  options: { now?: () => Date; idFactory?: () => string } = {}
): Promise<PricingSnapshot> {
  await ensureSchema(db);

  const backingModel = (input.backingModel ?? '').trim();
  if (!backingModel) {
    throw new Error('backingModel is required.');
  }
  validateNonNegativeRate(input.inputPerMillionUsd, 'inputPerMillionUsd');
  validateNonNegativeRate(input.outputPerMillionUsd, 'outputPerMillionUsd');
  validateNonNegativeRate(input.cachedPerMillionUsd, 'cachedPerMillionUsd');

  const existing = await db.execute<PricingSnapshotRow>(
    `SELECT id, backing_model, input_per_million_usd, output_per_million_usd, cached_per_million_usd, version, is_active, created_by, created_at
     FROM pricing_snapshots
     WHERE backing_model = ?
     ORDER BY version DESC
     LIMIT 1`,
    [backingModel]
  );

  const previousVersion = existing.length > 0 ? Number(existing[0].version) : 0;
  const nextVersion = previousVersion + 1;
  const makeId = options.idFactory ?? (() => randomUUID());
  const createdAt = (options.now ? options.now() : new Date()).toISOString();
  const slug = backingModel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const id = `ps-${slug}-v${nextVersion}-${makeId().slice(0, 8)}`;

  if (existing.length > 0) {
    await db.execute(
      `UPDATE pricing_snapshots
       SET is_active = 0
       WHERE backing_model = ? AND is_active = 1`,
      [backingModel]
    );
  }

  const snapshot: PricingSnapshot = {
    id,
    backingModel,
    inputPerMillionUsd: input.inputPerMillionUsd,
    outputPerMillionUsd: input.outputPerMillionUsd,
    cachedPerMillionUsd: input.cachedPerMillionUsd,
    version: nextVersion,
    isActive: true,
    createdBy: ctx.accountId,
    createdAt,
  };

  await db.execute(
    `INSERT INTO pricing_snapshots (id, backing_model, input_per_million_usd, output_per_million_usd, cached_per_million_usd, version, is_active, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      snapshot.id,
      snapshot.backingModel,
      snapshot.inputPerMillionUsd,
      snapshot.outputPerMillionUsd,
      snapshot.cachedPerMillionUsd,
      snapshot.version,
      1,
      snapshot.createdBy,
      snapshot.createdAt,
    ]
  );

  await recordAuditEvent(db, {
    cloudId: ctx.cloudId,
    actorAccountId: ctx.accountId,
    actorName: ctx.actorName,
    eventType: 'pricing.updated',
    summary: `Published Pricing Snapshot v${nextVersion} for ${backingModel} ($${input.inputPerMillionUsd}/$${input.outputPerMillionUsd}/$${input.cachedPerMillionUsd} per 1M tokens)`,
    metadata: {
      snapshotId: snapshot.id,
      backingModel: snapshot.backingModel,
      version: snapshot.version,
      previousVersion: previousVersion > 0 ? previousVersion : null,
      inputPerMillionUsd: snapshot.inputPerMillionUsd,
      outputPerMillionUsd: snapshot.outputPerMillionUsd,
      cachedPerMillionUsd: snapshot.cachedPerMillionUsd,
    },
    createdAt,
  });

  return snapshot;
}

function parseWorkspaceRow(row: AppSettingRow): ProjectWorkspaceConfig | null {
  try {
    const parsed = JSON.parse(row.setting_value) as Partial<ProjectWorkspaceConfig>;
    if (!parsed || typeof parsed.projectKey !== 'string' || typeof parsed.repoPath !== 'string') {
      return null;
    }
    return {
      projectKey: parsed.projectKey,
      repoPath: parsed.repoPath,
      updatedBy: String(parsed.updatedBy ?? row.updated_by),
      updatedAt: String(parsed.updatedAt ?? row.updated_at),
    };
  } catch {
    return null;
  }
}

/**
 * Lists all configured per-project Forge Remote workspace paths for a Jira tenant.
 */
export async function listProjectWorkspaces(
  db: SqlExecutor,
  cloudId: string
): Promise<ProjectWorkspaceConfig[]> {
  await ensureSchema(db);
  const prefix = `workspace:${cloudId}:%`;
  const rows = await db.execute<AppSettingRow>(
    `SELECT setting_key, cloud_id, setting_value, updated_by, updated_at
     FROM app_settings
     WHERE cloud_id = ? AND setting_key LIKE ?
     ORDER BY setting_key ASC`,
    [cloudId, prefix]
  );

  const configs: ProjectWorkspaceConfig[] = [];
  for (const row of rows) {
    const parsed = parseWorkspaceRow(row);
    if (parsed) configs.push(parsed);
  }
  return configs.sort((a, b) => a.projectKey.localeCompare(b.projectKey));
}

/**
 * Returns the configured workspace path for a Jira Project, or null if none is set.
 */
export async function getProjectWorkspacePath(
  db: SqlExecutor,
  cloudId: string,
  projectKey: string
): Promise<string | null> {
  await ensureSchema(db);
  const normalizedKey = (projectKey ?? '').trim().toUpperCase();
  if (!normalizedKey) return null;
  const key = workspaceSettingKey(cloudId, normalizedKey);
  const rows = await db.execute<AppSettingRow>(
    `SELECT setting_key, cloud_id, setting_value, updated_by, updated_at
     FROM app_settings
     WHERE setting_key = ? AND cloud_id = ?
     LIMIT 1`,
    [key, cloudId]
  );
  if (rows.length === 0) return null;
  const parsed = parseWorkspaceRow(rows[0]);
  return parsed?.repoPath ?? null;
}

/**
 * Creates or updates the optional Forge Remote repo workspace path for a Jira Project.
 * Records a `settings.updated` Audit Event.
 */
export async function setProjectWorkspace(
  db: SqlExecutor,
  ctx: SettingsActorContext,
  input: SetProjectWorkspaceInput,
  options: { now?: () => Date } = {}
): Promise<ProjectWorkspaceConfig> {
  await ensureSchema(db);
  const projectKey = (input.projectKey ?? '').trim().toUpperCase();
  const repoPath = (input.repoPath ?? '').trim();
  if (!projectKey) {
    throw new Error('projectKey is required.');
  }
  if (!repoPath) {
    throw new Error('repoPath is required.');
  }

  const key = workspaceSettingKey(ctx.cloudId, projectKey);
  const existingRows = await db.execute<AppSettingRow>(
    `SELECT setting_key, cloud_id, setting_value, updated_by, updated_at
     FROM app_settings
     WHERE setting_key = ? AND cloud_id = ?
     LIMIT 1`,
    [key, ctx.cloudId]
  );
  const existing = existingRows.length > 0 ? parseWorkspaceRow(existingRows[0]) : null;
  const updatedAt = (options.now ? options.now() : new Date()).toISOString();

  const config: ProjectWorkspaceConfig = {
    projectKey,
    repoPath,
    updatedBy: ctx.accountId,
    updatedAt,
  };
  const serialized = JSON.stringify(config);

  if (existingRows.length > 0) {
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
    eventType: 'settings.updated',
    projectKey,
    summary: `Set workspace path for Project ${projectKey} to ${repoPath}`,
    metadata: {
      setting: 'workspace',
      projectKey,
      repoPath,
      previousRepoPath: existing?.repoPath ?? null,
    },
    createdAt: updatedAt,
  });

  return config;
}

/**
 * Removes the configured workspace path for a Jira Project and logs `settings.updated`.
 */
export async function removeProjectWorkspace(
  db: SqlExecutor,
  ctx: SettingsActorContext,
  projectKey: string,
  options: { now?: () => Date } = {}
): Promise<boolean> {
  await ensureSchema(db);
  const normalizedKey = (projectKey ?? '').trim().toUpperCase();
  if (!normalizedKey) {
    throw new Error('projectKey is required.');
  }

  const key = workspaceSettingKey(ctx.cloudId, normalizedKey);
  const existingRows = await db.execute<AppSettingRow>(
    `SELECT setting_key, cloud_id, setting_value, updated_by, updated_at
     FROM app_settings
     WHERE setting_key = ? AND cloud_id = ?
     LIMIT 1`,
    [key, ctx.cloudId]
  );
  if (existingRows.length === 0) return false;
  const existing = parseWorkspaceRow(existingRows[0]);

  await db.execute(
    `DELETE FROM app_settings WHERE setting_key = ? AND cloud_id = ?`,
    [key, ctx.cloudId]
  );

  const updatedAt = (options.now ? options.now() : new Date()).toISOString();
  await recordAuditEvent(db, {
    cloudId: ctx.cloudId,
    actorAccountId: ctx.accountId,
    actorName: ctx.actorName,
    eventType: 'settings.updated',
    projectKey: normalizedKey,
    summary: `Removed workspace path for Project ${normalizedKey}`,
    metadata: {
      setting: 'workspace',
      projectKey: normalizedKey,
      repoPath: null,
      previousRepoPath: existing?.repoPath ?? null,
    },
    createdAt: updatedAt,
  });

  return true;
}

/**
 * Returns the default Confluence Space ID configured for Spend Reports, or null.
 */
export async function getDefaultConfluenceSpace(
  db: SqlExecutor,
  cloudId: string
): Promise<string | null> {
  await ensureSchema(db);
  const key = confluenceDefaultSpaceSettingKey(cloudId);
  const rows = await db.execute<AppSettingRow>(
    `SELECT setting_key, cloud_id, setting_value, updated_by, updated_at
     FROM app_settings
     WHERE setting_key = ? AND cloud_id = ?
     LIMIT 1`,
    [key, cloudId]
  );
  if (rows.length === 0) return null;
  const value = String(rows[0].setting_value ?? '').trim();
  return value.length > 0 ? value : null;
}

/**
 * Sets the default Confluence Space ID for Spend Reports and logs `settings.updated`.
 */
export async function setDefaultConfluenceSpace(
  db: SqlExecutor,
  ctx: SettingsActorContext,
  spaceId: string,
  options: { now?: () => Date } = {}
): Promise<string> {
  await ensureSchema(db);
  const trimmed = (spaceId ?? '').trim();
  if (!trimmed) {
    throw new Error('spaceId is required.');
  }

  const key = confluenceDefaultSpaceSettingKey(ctx.cloudId);
  const previousSpaceId = await getDefaultConfluenceSpace(db, ctx.cloudId);
  const updatedAt = (options.now ? options.now() : new Date()).toISOString();

  const existingRows = await db.execute<AppSettingRow>(
    `SELECT setting_key, cloud_id, setting_value, updated_by, updated_at
     FROM app_settings
     WHERE setting_key = ? AND cloud_id = ?
     LIMIT 1`,
    [key, ctx.cloudId]
  );

  if (existingRows.length > 0) {
    await db.execute(
      `UPDATE app_settings
       SET setting_value = ?, updated_by = ?, updated_at = ?
       WHERE setting_key = ? AND cloud_id = ?`,
      [trimmed, ctx.accountId, updatedAt, key, ctx.cloudId]
    );
  } else {
    await db.execute(
      `INSERT INTO app_settings (setting_key, cloud_id, setting_value, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [key, ctx.cloudId, trimmed, ctx.accountId, updatedAt]
    );
  }

  await recordAuditEvent(db, {
    cloudId: ctx.cloudId,
    actorAccountId: ctx.accountId,
    actorName: ctx.actorName,
    eventType: 'settings.updated',
    summary: `Set default Confluence Space to ${trimmed}`,
    metadata: {
      setting: 'confluence_default_space',
      spaceId: trimmed,
      previousSpaceId,
    },
    createdAt: updatedAt,
  });

  return trimmed;
}

interface HealthCapableRemoteClient extends Omit<Partial<RemoteClient>, 'getHealth'> {
  getHealth?: () => Promise<{
    status?: string;
    litellmConfigured?: boolean;
    geminiConfigured?: boolean;
    anthropicConfigured?: boolean;
    openaiConfigured?: boolean;
  }>;
}

/**
 * Checks Forge Remote `/health` connectivity status using strictly boolean configuration
 * flags. Never exposes API keys, tokens, or secrets.
 */
export async function getGatewayHealth(
  remoteClient?: HealthCapableRemoteClient,
  options: { geminiApiKey?: string } = {}
): Promise<GatewayHealthStatus> {
  const checkedAt = new Date().toISOString();
  const hasDirectGemini = Boolean(
    (options.geminiApiKey ?? process.env.GEMINI_API_KEY ?? '').trim()
  );

  if (!remoteClient || typeof remoteClient.getHealth !== 'function') {
    return {
      reachable: false,
      status: hasDirectGemini ? 'degraded' : 'unavailable',
      litellmConfigured: false,
      geminiConfigured: hasDirectGemini,
      anthropicConfigured: false,
      openaiConfigured: false,
      checkedAt,
      message: hasDirectGemini
        ? 'Direct Gemini live execution is active. LiteLLM / Forge Remote is optional for Actual gateway billing.'
        : 'Health probe is not configured on the current remote client.',
    };
  }

  try {
    const raw = await remoteClient.getHealth();
    const ok = raw?.status === 'ok';
    return {
      reachable: ok,
      status: ok ? 'ok' : hasDirectGemini ? 'degraded' : 'unavailable',
      litellmConfigured: Boolean(raw?.litellmConfigured),
      geminiConfigured: Boolean(raw?.geminiConfigured) || hasDirectGemini,
      anthropicConfigured: Boolean(raw?.anthropicConfigured),
      openaiConfigured: Boolean(raw?.openaiConfigured),
      checkedAt,
      ...(hasDirectGemini && !ok
        ? {
            message:
              'Direct Gemini live execution is active. LiteLLM / Forge Remote is currently unreachable.',
          }
        : {}),
    };
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : 'Unable to reach Forge Remote /health.';
    const safeMessage = /<!DOCTYPE|<html|<style/i.test(rawMessage)
      ? 'Forge Remote is currently unreachable.'
      : rawMessage;
    return {
      reachable: false,
      status: hasDirectGemini ? 'degraded' : 'unavailable',
      litellmConfigured: false,
      geminiConfigured: hasDirectGemini,
      anthropicConfigured: false,
      openaiConfigured: false,
      checkedAt,
      message: hasDirectGemini
        ? `Direct Gemini live execution is active (LiteLLM / Forge Remote unreachable: ${safeMessage}).`
        : safeMessage,
    };
  }
}

function normalizeStartBound(startDate: string): string {
  const trimmed = startDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T00:00:00.000Z`;
  }
  return trimmed;
}

function normalizeEndBound(endDate: string): string {
  const trimmed = endDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T23:59:59.999Z`;
  }
  return trimmed;
}

/**
 * Extended Audit Event query helper supporting date range, event type prefix (e.g. `run.*`),
 * actor text search, Project key, and Jira Issue key filtering.
 */
export async function queryAuditEvents(
  db: SqlExecutor,
  filter: AuditLogQueryFilter = {}
): Promise<AuditEvent[]> {
  await ensureSchema(db);
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filter.cloudId) {
    conditions.push('cloud_id = ?');
    params.push(filter.cloudId);
  }
  if (filter.actorAccountId) {
    conditions.push('actor_account_id = ?');
    params.push(filter.actorAccountId);
  }
  if (filter.projectKey) {
    conditions.push('project_key = ?');
    params.push(filter.projectKey.trim().toUpperCase());
  }
  if (filter.issueKey) {
    conditions.push('issue_key = ?');
    params.push(filter.issueKey.trim().toUpperCase());
  }
  if (filter.eventType && filter.eventType.trim()) {
    const typeFilter = filter.eventType.trim();
    if (typeFilter.endsWith('.*')) {
      conditions.push('event_type LIKE ?');
      params.push(`${typeFilter.slice(0, -1)}%`);
    } else if (typeFilter.endsWith('*')) {
      conditions.push('event_type LIKE ?');
      params.push(`${typeFilter.slice(0, -1)}%`);
    } else {
      conditions.push('event_type = ?');
      params.push(typeFilter);
    }
  }
  if (filter.startDate && filter.startDate.trim()) {
    conditions.push('created_at >= ?');
    params.push(normalizeStartBound(filter.startDate));
  }
  if (filter.endDate && filter.endDate.trim()) {
    conditions.push('created_at <= ?');
    params.push(normalizeEndBound(filter.endDate));
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.max(1, Math.min(500, Math.floor(filter.limit ?? 200)));

  const rows = await db.execute<AuditEventRow>(
    `SELECT id, cloud_id, actor_account_id, actor_name, event_type, project_key, issue_key, summary, metadata_json, created_at
     FROM audit_events
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT ${limit}`,
    params
  );

  const mapped: AuditEvent[] = rows.map((row) => ({
    id: String(row.id),
    cloudId: String(row.cloud_id),
    actorAccountId: String(row.actor_account_id),
    actorName: String(row.actor_name),
    eventType: row.event_type as AuditEventType,
    projectKey: row.project_key ?? null,
    issueKey: row.issue_key ?? null,
    summary: String(row.summary),
    metadataJson: String(row.metadata_json),
    createdAt: String(row.created_at),
  }));

  if (filter.actor && filter.actor.trim()) {
    const needle = filter.actor.trim().toLowerCase();
    return mapped.filter(
      (evt) =>
        evt.actorName.toLowerCase().includes(needle) ||
        evt.actorAccountId.toLowerCase().includes(needle)
    );
  }

  return mapped;
}
