import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';

@ApiTags('audit')
@Controller('v1/audit')
export class AuditController {
  constructor(private readonly db: DatabaseService) {}

  @RequireScopes('read')
  @Get()
  async listAudit(
    @Query('action') action?: string,
    @Query('resourceType') resourceType?: string,
    @Query('actorId') actorId?: string,
    @Query('category') category = 'all',
    @Query('q') q?: string,
    @Query('limit') limitStr = '80',
    @Req() req?: AuthenticatedRequest,
  ) {
    const limit = Math.min(200, Math.max(1, Number(limitStr) || 80));
    const isAdmin = req?.actor?.scopes?.includes('auth:admin');

    const params: unknown[] = [DEFAULT_TENANT_ID];
    const where: string[] = ['tenant_id = $1'];

    if (!isAdmin && req?.actor?.actorId) {
      params.push(req.actor.actorId);
      where.push(`actor_id = $${params.length}`);
    } else if (actorId && actorId !== 'all') {
      params.push(actorId);
      where.push(`actor_id = $${params.length}`);
    }

    if (category === 'login') {
      where.push(`action LIKE 'auth.%'`);
    } else if (category === 'operation') {
      where.push(`action NOT LIKE 'auth.%'`);
    }

    if (action && action.trim()) {
      params.push(`%${action.trim()}%`);
      where.push(`action ILIKE $${params.length}`);
    }
    if (resourceType && resourceType.trim()) {
      params.push(resourceType.trim());
      where.push(`resource_type = $${params.length}`);
    }
    if (q && q.trim()) {
      params.push(`%${q.trim()}%`);
      where.push(
        `(summary ILIKE $${params.length} OR action ILIKE $${params.length} OR actor_label ILIKE $${params.length} OR COALESCE(ip, '') ILIKE $${params.length})`,
      );
    }
    params.push(limit);

    const res = await this.db.pool.query(
      `SELECT id, actor_type, actor_id, actor_label, action, resource_type, resource_id, summary, meta_json, ip, created_at
       FROM audit_logs
       WHERE ${where.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT $${params.length}`,
      params,
    );

    return {
      items: res.rows.map((r) => ({
        id: r.id,
        actorType: r.actor_type,
        actorId: r.actor_id,
        actorLabel: r.actor_label,
        action: r.action,
        category: String(r.action || '').startsWith('auth.') ? 'login' : 'operation',
        resourceType: r.resource_type,
        resourceId: r.resource_id,
        summary: r.summary,
        meta: r.meta_json || {},
        ip: r.ip,
        createdAt: r.created_at,
      })),
    };
  }
}
