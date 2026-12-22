import { randomUUID } from 'node:crypto';
import type { SqlExecutor } from '../db/sqlClient';
import type { AuditEvent, AuditEventType } from '../shared/types';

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

export interface RecordAuditEventInput {
  id?: string;
  cloudId: string;
  actorAccountId: string;
  actorName: string;
  eventType: AuditEventType;
  projectKey?: string | null;
  issueKey?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt?: string;
}

export interface AuditEventFilter {
  cloudId?: string;
  eventType?: AuditEventType;
  projectKey?: string;
  issueKey?: string;
  actorAccountId?: string;
  limit?: number;
}

function mapAuditEventRow(row: AuditEventRow): AuditEvent {
  return {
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
  };
}

/**
 * Appends an immutable Audit Event row.
 */
export async function recordAuditEvent(
  db: SqlExecutor,
  input: RecordAuditEventInput
): Promise<AuditEvent> {
  const event: AuditEvent = {
    id: input.id ?? `evt-${randomUUID()}`,
    cloudId: input.cloudId,
    actorAccountId: input.actorAccountId,
    actorName: input.actorName,
    eventType: input.eventType,
    projectKey: input.projectKey ?? null,
    issueKey: input.issueKey ?? null,
    summary: input.summary,
    metadataJson: JSON.stringify(input.metadata ?? {}),
    createdAt: input.createdAt ?? new Date().toISOString(),
  };

  await db.execute(
    `INSERT INTO audit_events (id, cloud_id, actor_account_id, actor_name, event_type, project_key, issue_key, summary, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      event.id,
      event.cloudId,
      event.actorAccountId,
      event.actorName,
      event.eventType,
      event.projectKey,
      event.issueKey,
      event.summary,
      event.metadataJson,
      event.createdAt,
    ]
  );

  return event;
}

/**
 * Queries append-only Audit Events newest-first with optional filters.
 */
export async function listAuditEvents(
  db: SqlExecutor,
  filter: AuditEventFilter = {}
): Promise<AuditEvent[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filter.cloudId) {
    conditions.push('cloud_id = ?');
    params.push(filter.cloudId);
  }
  if (filter.eventType) {
    conditions.push('event_type = ?');
    params.push(filter.eventType);
  }
  if (filter.projectKey) {
    conditions.push('project_key = ?');
    params.push(filter.projectKey);
  }
  if (filter.issueKey) {
    conditions.push('issue_key = ?');
    params.push(filter.issueKey);
  }
  if (filter.actorAccountId) {
    conditions.push('actor_account_id = ?');
    params.push(filter.actorAccountId);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.max(1, Math.min(500, Math.floor(filter.limit ?? 100)));

  const rows = await db.execute<AuditEventRow>(
    `SELECT id, cloud_id, actor_account_id, actor_name, event_type, project_key, issue_key, summary, metadata_json, created_at
     FROM audit_events
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT ${limit}`,
    params
  );

  return rows.map(mapAuditEventRow);
}
