import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { CryptoService } from '../common/crypto.service.js';
import { AuditService } from '../common/audit.service.js';
import { RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';

const updatePolicySchema = z.object({
  routerModel: z.string().min(1).optional(),
  reasonerModel: z.string().min(1).optional(),
  confidenceThreshold: z.number().min(30).max(99).optional(),
  refundCapCny: z.number().min(0).max(100000).optional(),
  supervisorEnabled: z.boolean().optional(),
});

const createProcedureSchema = z.object({
  name: z.string().min(1).max(120),
  siteIds: z.array(z.string().uuid()).default([]),
  requireAuth: z.boolean().default(false),
  triggerDesc: z.string().min(1),
  stepsMd: z.string().min(1),
  guardrailSummary: z.string().default('高危动作或低置信度强制转人工审批'),
  toolNames: z.array(z.string()).default([]),
});

const updateProcedureSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  siteIds: z.array(z.string().uuid()).optional(),
  requireAuth: z.boolean().optional(),
  triggerDesc: z.string().min(1).optional(),
  stepsMd: z.string().min(1).optional(),
  enabled: z.boolean().optional(),
  guardrailSummary: z.string().optional(),
});

const createConnectorSchema = z.object({
  name: z.string().min(1).max(120),
  type: z.enum(['mcp', 'rest']),
  endpoint: z.string().min(1).max(500),
  authConfig: z.string().default('API Key'),
  description: z.string().default(''),
  timeoutMs: z.number().min(500).max(60000).default(10000),
  siteIds: z.array(z.string().uuid()).default([]),
});

const updateConnectorSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  endpoint: z.string().min(1).max(500).optional(),
  authConfig: z.string().optional(),
  description: z.string().optional(),
  timeoutMs: z.number().min(500).max(60000).optional(),
  enabled: z.boolean().optional(),
  siteIds: z.array(z.string().uuid()).optional(),
});

@ApiTags('ai-ops')
@Controller('v1')
export class AiOpsController {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  @RequireScopes('read')
  @Get('ai/policy')
  async getPolicy() {
    const res = await this.db.pool.query(
      `SELECT id, name, plan, model_policy_json FROM tenants WHERE id = $1`,
      [DEFAULT_TENANT_ID],
    );
    const row = res.rows[0];
    const policy = (row?.model_policy_json || {}) as Record<string, unknown>;
    return {
      tenantId: row?.id || DEFAULT_TENANT_ID,
      tenantName: row?.name || '猎看Agent客服系统 (AIChat)',
      plan: row?.plan || 'enterprise',
      policy: {
        routerModel: String(policy.routerModel || 'gemini-2.5-flash / qwen-turbo (Router <300ms)'),
        reasonerModel: String(policy.reasonerModel || 'claude-3.7-sonnet / gpt-4.1 (Reasoner)'),
        confidenceThreshold: Number(policy.confidenceThreshold ?? 72),
        refundCapCny: Number(policy.refundCapCny ?? 500),
        supervisorEnabled: policy.supervisorEnabled !== false,
      },
    };
  }

  @RequireScopes('ops:write')
  @Patch('ai/policy')
  async updatePolicy(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = updatePolicySchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const curRes = await this.db.pool.query(
      `SELECT model_policy_json FROM tenants WHERE id = $1`,
      [DEFAULT_TENANT_ID],
    );
    const merged = {
      ...(curRes.rows[0]?.model_policy_json || {}),
      ...parsed.data,
    };

    await this.db.pool.query(
      `UPDATE tenants SET model_policy_json = $1::jsonb WHERE id = $2`,
      [JSON.stringify(merged), DEFAULT_TENANT_ID],
    );
    await this.audit.log({
      actor: req.actor,
      action: 'ai.policy.update',
      resourceType: 'tenant_policy',
      summary: `更新全局模型路由与安全护栏策略（置信度阈值 ${merged.confidenceThreshold}%，退款上限 ¥${merged.refundCapCny}）`,
    });
    return { policy: merged };
  }

  @RequireScopes('read')
  @Get('procedures')
  async listProcedures(
    @Query('siteId') rawSiteId?: string,
    @Query('scopeMode') scopeMode = 'effective',
  ) {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const siteId =
      rawSiteId === 'global'
        ? 'global'
        : rawSiteId && rawSiteId !== 'all' && uuidRe.test(rawSiteId)
          ? rawSiteId
          : null;

    const procParams: unknown[] = [DEFAULT_TENANT_ID];
    let procWhere = `tenant_id = $1`;
    if (siteId === 'global' || (siteId && scopeMode === 'global')) {
      procWhere += ` AND cardinality(site_ids) = 0`;
    } else if (siteId && scopeMode === 'exclusive') {
      procParams.push(siteId);
      procWhere += ` AND $2::uuid = ANY(site_ids)`;
    } else if (siteId) {
      procParams.push(siteId);
      procWhere += ` AND ($2::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)`;
    }

    const [procRes, siteRes] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM procedures WHERE ${procWhere} ORDER BY created_at ASC`,
        procParams,
      ),
      this.db.pool.query(`SELECT id, name, theme_json FROM sites WHERE tenant_id = $1`, [
        DEFAULT_TENANT_ID,
      ]),
    ]);
    const siteMap = new Map(
      siteRes.rows.map((s) => {
        const theme = (s.theme_json || {}) as Record<string, unknown>;
        return [s.id as string, String(theme.shortName || s.name)];
      }),
    );
    return {
      items: procRes.rows.map((p) => {
        const g = (p.guardrails_json || {}) as Record<string, unknown>;
        const siteIds = Array.isArray(p.site_ids) ? (p.site_ids as string[]) : [];
        return {
          id: p.id,
          name: p.name,
          siteIds,
          isGlobal: siteIds.length === 0,
          siteNames: siteIds.length > 0 ? siteIds.map((id) => siteMap.get(id) || id) : ['全局通用'],
          requireAuth: Boolean(p.require_auth),
          triggerDesc: p.trigger_desc,
          stepsMd: p.steps_md,
          enabled: Boolean(p.enabled),
          guardrailSummary: String(g.summary || ''),
          hitCount: Number(g.hitCount ?? 0),
          toolNames: Array.isArray(g.toolNames) ? g.toolNames : [],
          updatedAt: p.updated_at,
        };
      }),
    };
  }

  @RequireScopes('ops:write')
  @Post('procedures')
  async createProcedure(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = createProcedureSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const guardrailsJson = {
      summary: d.guardrailSummary,
      hitCount: 0,
      toolNames: d.toolNames,
    };
    const res = await this.db.pool.query(
      `INSERT INTO procedures (tenant_id, name, site_ids, require_auth, trigger_desc, steps_md, guardrails_json, enabled)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, TRUE)
       RETURNING *`,
      [
        DEFAULT_TENANT_ID,
        d.name,
        d.siteIds,
        d.requireAuth,
        d.triggerDesc,
        d.stepsMd,
        JSON.stringify(guardrailsJson),
      ],
    );
    await this.audit.log({
      actor: req.actor,
      action: 'procedures.create',
      resourceType: 'procedure',
      resourceId: String(res.rows[0].id),
      summary: `新增 AOP 业务流程「${d.name}」`,
    });
    return { item: res.rows[0] };
  }

  @RequireScopes('ops:write')
  @Patch('procedures/:id')
  async updateProcedure(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const parsed = updateProcedureSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const cur = await this.db.pool.query(
      `SELECT * FROM procedures WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!cur.rows[0]) throw new NotFoundException('Procedure not found');
    const row = cur.rows[0];
    const nextGuardrails = {
      ...(row.guardrails_json || {}),
      ...(parsed.data.guardrailSummary ? { summary: parsed.data.guardrailSummary } : {}),
    };

    const res = await this.db.pool.query(
      `UPDATE procedures
       SET name = $1, site_ids = $2::uuid[], require_auth = $3, trigger_desc = $4, steps_md = $5, enabled = $6, guardrails_json = $7::jsonb, updated_at = NOW()
       WHERE id = $8 AND tenant_id = $9
       RETURNING *`,
      [
        parsed.data.name ?? row.name,
        parsed.data.siteIds ?? row.site_ids,
        parsed.data.requireAuth ?? row.require_auth,
        parsed.data.triggerDesc ?? row.trigger_desc,
        parsed.data.stepsMd ?? row.steps_md,
        parsed.data.enabled ?? row.enabled,
        JSON.stringify(nextGuardrails),
        id,
        DEFAULT_TENANT_ID,
      ],
    );
    await this.audit.log({
      actor: req.actor,
      action: 'procedures.update',
      resourceType: 'procedure',
      resourceId: id,
      summary: `更新 AOP 流程「${res.rows[0].name}」`,
    });
    return { item: res.rows[0] };
  }

  @RequireScopes('ops:write')
  @Delete('procedures/:id')
  async deleteProcedure(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const res = await this.db.pool.query(
      `DELETE FROM procedures WHERE id = $1 AND tenant_id = $2 RETURNING id, name`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('Procedure not found');
    await this.audit.log({
      actor: req.actor,
      action: 'procedures.delete',
      resourceType: 'procedure',
      resourceId: id,
      summary: `删除 AOP 流程「${res.rows[0].name}」`,
    });
    return { deleted: true, id };
  }

  @RequireScopes('read')
  @Get('connectors')
  async listConnectors(
    @Query('siteId') rawSiteId?: string,
    @Query('scopeMode') scopeMode = 'effective',
  ) {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const siteId =
      rawSiteId === 'global'
        ? 'global'
        : rawSiteId && rawSiteId !== 'all' && uuidRe.test(rawSiteId)
          ? rawSiteId
          : null;

    const connParams: unknown[] = [DEFAULT_TENANT_ID];
    let connWhere = `tenant_id = $1`;
    if (siteId === 'global' || (siteId && scopeMode === 'global')) {
      connWhere += ` AND cardinality(site_ids) = 0`;
    } else if (siteId && scopeMode === 'exclusive') {
      connParams.push(siteId);
      connWhere += ` AND $2::uuid = ANY(site_ids)`;
    } else if (siteId) {
      connParams.push(siteId);
      connWhere += ` AND ($2::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)`;
    }

    const [res, siteRes] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM connectors WHERE ${connWhere} ORDER BY created_at ASC`,
        connParams,
      ),
      this.db.pool.query(`SELECT id, name, theme_json FROM sites WHERE tenant_id = $1`, [
        DEFAULT_TENANT_ID,
      ]),
    ]);
    const siteMap = new Map(
      siteRes.rows.map((s) => {
        const theme = (s.theme_json || {}) as Record<string, unknown>;
        return [s.id as string, String(theme.shortName || s.name)];
      }),
    );

    return {
      items: res.rows.map((c) => {
        const s = (c.schema_json || {}) as Record<string, unknown>;
        const siteIds = Array.isArray(c.site_ids) ? (c.site_ids as string[]) : [];
        return {
          id: c.id,
          name: c.name,
          type: c.type,
          protocolLabel: c.type === 'mcp' ? 'MCP Server' : 'REST API',
          endpoint: c.endpoint,
          authConfig: c.auth_config_enc || 'API Key',
          timeoutMs: c.timeout_ms,
          enabled: Boolean(c.enabled),
          siteIds,
          isGlobal: siteIds.length === 0,
          siteNames: siteIds.length > 0 ? siteIds.map((id) => siteMap.get(id) || id) : ['全局通用'],
          latencyMs: s.latencyMs !== undefined ? Number(s.latencyMs) : null,
          callsToday: Number(s.callsToday ?? 0),
          health: String(s.health || 'untested'),
          lastHttpStatus: s.lastHttpStatus !== undefined ? Number(s.lastHttpStatus) : null,
          lastError: s.lastError ? String(s.lastError) : null,
          description: String(s.description || ''),
          updatedAt: c.updated_at,
        };
      }),
    };
  }

  @RequireScopes('ops:write')
  @Post('connectors')
  async createConnector(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = createConnectorSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const urlCheck = this.crypto.validateExternalUrl(d.endpoint);
    if (!urlCheck.ok) throw new BadRequestException(urlCheck.reason);
    const schemaJson = {
      latencyMs: null,
      callsToday: 0,
      health: 'untested',
      description: d.description,
    };
    const res = await this.db.pool.query(
      `INSERT INTO connectors (tenant_id, type, name, endpoint, auth_config_enc, schema_json, timeout_ms, enabled, site_ids)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, TRUE, $8::uuid[])
       RETURNING *`,
      [
        DEFAULT_TENANT_ID,
        d.type,
        d.name,
        d.endpoint,
        d.authConfig,
        JSON.stringify(schemaJson),
        d.timeoutMs,
        d.siteIds,
      ],
    );
    await this.audit.log({
      actor: req.actor,
      action: 'connectors.create',
      resourceType: 'connector',
      resourceId: String(res.rows[0].id),
      summary: `注册外部工具连接器「${d.name}」(${d.type.toUpperCase()})`,
    });
    return { item: res.rows[0] };
  }

  @RequireScopes('ops:write')
  @Patch('connectors/:id')
  async updateConnector(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const parsed = updateConnectorSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const cur = await this.db.pool.query(
      `SELECT * FROM connectors WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!cur.rows[0]) throw new NotFoundException('Connector not found');
    const row = cur.rows[0];

    let nextEndpoint = String(row.endpoint);
    if (d.endpoint !== undefined) {
      const urlCheck = this.crypto.validateExternalUrl(d.endpoint);
      if (!urlCheck.ok) throw new BadRequestException(urlCheck.reason);
      nextEndpoint = urlCheck.normalized!;
    }
    const nextSchema = {
      ...(row.schema_json || {}),
      ...(d.description !== undefined ? { description: d.description } : {}),
    };

    const res = await this.db.pool.query(
      `UPDATE connectors
       SET name = $1, endpoint = $2, auth_config_enc = $3, schema_json = $4::jsonb,
           timeout_ms = $5, enabled = $6, site_ids = $7::uuid[], updated_at = NOW()
       WHERE id = $8 AND tenant_id = $9
       RETURNING *`,
      [
        d.name ?? row.name,
        nextEndpoint,
        d.authConfig ?? row.auth_config_enc,
        JSON.stringify(nextSchema),
        d.timeoutMs ?? row.timeout_ms,
        d.enabled ?? row.enabled,
        d.siteIds ?? row.site_ids,
        id,
        DEFAULT_TENANT_ID,
      ],
    );
    await this.audit.log({
      actor: req.actor,
      action: 'connectors.update',
      resourceType: 'connector',
      resourceId: id,
      summary: `更新外部连接器「${res.rows[0].name}」配置`,
    });
    return { item: res.rows[0] };
  }

  @RequireScopes('ops:write')
  @Post('connectors/:id/test')
  async testConnector(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const cur = await this.db.pool.query(
      `SELECT * FROM connectors WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!cur.rows[0]) throw new NotFoundException('Connector not found');

    const row = cur.rows[0];
    const endpoint = String(row.endpoint);
    const urlCheck = this.crypto.validateExternalUrl(endpoint);
    if (!urlCheck.ok) {
      throw new BadRequestException(urlCheck.reason);
    }

    const start = Date.now();
    const timeoutMs = Math.min(Number(row.timeout_ms || 10000), 8000);
    let ok = false;
    let health: 'healthy' | 'degraded' | 'unreachable' = 'unreachable';
    let httpStatus: number | null = null;
    let errorMsg: string | null = null;

    try {
      const resp = await fetch(urlCheck.normalized!, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
      httpStatus = resp.status;
      if (resp.status >= 200 && resp.status < 400) {
        ok = true;
        health = 'healthy';
      } else if (resp.status >= 400 && resp.status < 500) {
        // Endpoint is live and reachable; 401/403/405 typically indicates auth or POST-only route
        ok = true;
        health = 'degraded';
        errorMsg = `HTTP ${resp.status}（服务可达，可能需要业务鉴权或 POST 方法）`;
      } else {
        ok = false;
        health = 'degraded';
        errorMsg = `上游返回 HTTP ${resp.status}`;
      }
    } catch (err) {
      ok = false;
      health = 'unreachable';
      errorMsg = err instanceof Error ? err.message : '连接超时或域名不可达';
    }

    const latencyMs = Math.max(1, Date.now() - start);
    const checkedAt = new Date().toISOString();
    const nextSchema = {
      ...(row.schema_json || {}),
      latencyMs,
      health,
      lastHttpStatus: httpStatus,
      lastError: errorMsg,
      lastTestedAt: checkedAt,
    };

    await this.db.pool.query(
      `UPDATE connectors SET schema_json = $1::jsonb, updated_at = NOW() WHERE id = $2`,
      [JSON.stringify(nextSchema), id],
    );

    await this.audit.log({
      actor: req.actor,
      action: 'connector.test',
      resourceType: 'connector',
      resourceId: id,
      summary: `探活连接器「${row.name}」：${health} (${latencyMs}ms${httpStatus ? `, HTTP ${httpStatus}` : ''})`,
    });

    return {
      ok,
      id,
      name: row.name,
      endpoint,
      latencyMs,
      httpStatus,
      health,
      error: errorMsg,
      checkedAt,
    };
  }

  @RequireScopes('ops:write')
  @Delete('connectors/:id')
  async deleteConnector(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const res = await this.db.pool.query(
      `DELETE FROM connectors WHERE id = $1 AND tenant_id = $2 RETURNING id, name`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('Connector not found');
    await this.audit.log({
      actor: req.actor,
      action: 'connectors.delete',
      resourceType: 'connector',
      resourceId: id,
      summary: `删除外部连接器「${res.rows[0].name}」`,
    });
    return { deleted: true, id };
  }
}
