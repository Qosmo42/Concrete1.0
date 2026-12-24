import { Injectable } from '@nestjs/common';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import type { RequestActor } from './auth.types.js';

export interface AuditInput {
  actor?: Partial<RequestActor>;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  summary: string;
  meta?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(private readonly db: DatabaseService) {}

  async log(input: AuditInput): Promise<void> {
    try {
      await this.db.pool.query(
        `INSERT INTO audit_logs (
          tenant_id, actor_type, actor_id, actor_label, action, resource_type, resource_id, summary, meta_json, ip
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
        [
          input.actor?.tenantId || DEFAULT_TENANT_ID,
          input.actor?.actorType || 'system',
          input.actor?.actorId || null,
          input.actor?.actorLabel || 'system',
          input.action,
          input.resourceType,
          input.resourceId || null,
          input.summary,
          JSON.stringify(input.meta || {}),
          input.actor?.ip || null,
        ],
      );
    } catch (err) {
      console.error('[omnidesk-audit] Failed to write audit log:', err);
    }
  }
}
