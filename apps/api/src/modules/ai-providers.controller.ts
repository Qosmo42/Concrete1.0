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
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { CryptoService } from '../common/crypto.service.js';
import { AuditService } from '../common/audit.service.js';
import { AiClientService } from '../infra/ai-client.service.js';
import { RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';

const modelItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).optional(),
  capabilities: z.array(z.enum(['chat', 'embedding', 'rerank'])).default(['chat']),
});

const createProviderSchema = z.object({
  name: z.string().min(1).max(100),
  providerType: z.enum(['openai_compatible', 'anthropic', 'gemini']).default('openai_compatible'),
  baseUrl: z.string().min(1).max(500),
  apiKey: z.string().max(500).default(''),
  models: z.array(modelItemSchema).default([]),
  extraHeaders: z.record(z.string()).optional(),
  timeoutMs: z.number().min(2000).max(120000).default(20000),
  maxRetries: z.number().min(0).max(5).default(1),
  enabled: z.boolean().default(true),
});

const updateProviderSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  providerType: z.enum(['openai_compatible', 'anthropic', 'gemini']).optional(),
  baseUrl: z.string().min(1).max(500).optional(),
  apiKey: z.string().min(1).max(500).optional(),
  models: z.array(modelItemSchema).optional(),
  extraHeaders: z.record(z.string()).optional(),
  timeoutMs: z.number().min(2000).max(120000).optional(),
  maxRetries: z.number().min(0).max(5).optional(),
  enabled: z.boolean().optional(),
});

const SCENE_LIST = [
  'intent_router',
  'chat_reply',
  'agent_copilot',
  'embedding',
  'rerank',
  'auto_analysis',
  'faq_generation',
  'lead_extraction',
] as const;

const updateRouteSchema = z.object({
  siteId: z.string().uuid().nullable().optional(),
  primaryProviderId: z.string().uuid().nullable().optional(),
  primaryModel: z.string().max(160).nullable().optional(),
  fallbackProviderId: z.string().uuid().nullable().optional(),
  fallbackModel: z.string().max(160).nullable().optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().min(64).max(32768).optional(),
  timeoutMs: z.number().min(2000).max(120000).optional(),
  dailyTokenLimit: z.number().int().min(0).nullable().optional(),
  enabled: z.boolean().optional(),
});

function formatProvider(row: Record<string, unknown>) {
  return {
    id: row.id,
    name: row.name,
    providerType: row.provider_type,
    baseUrl: row.base_url,
    apiKeyMasked: row.api_key_masked,
    models: Array.isArray(row.models_json) ? row.models_json : [],
    timeoutMs: Number(row.timeout_ms ?? 20000),
    maxRetries: Number(row.max_retries ?? 1),
    enabled: Boolean(row.enabled),
    healthStatus: row.health_status,
    lastLatencyMs: row.last_latency_ms !== null ? Number(row.last_latency_ms) : null,
    lastError: row.last_error || null,
    lastTestedAt: row.last_tested_at,
    updatedAt: row.updated_at,
  };
}

@ApiTags('ai-providers')
@Controller('v1/ai')
export class AiProvidersController {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly ai: AiClientService,
  ) {}

  @RequireScopes('read')
  @Get('providers')
  async listProviders() {
    const res = await this.db.pool.query(
      `SELECT * FROM ai_providers WHERE tenant_id = $1 ORDER BY created_at ASC`,
      [DEFAULT_TENANT_ID],
    );
    return { items: res.rows.map(formatProvider) };
  }

  private async autoBindUnboundRoutes(
    providerId: string,
    models: Array<{ id: string; label?: string; capabilities?: string[] }>,
    forceOverwriteChatReply = false,
  ): Promise<string[]> {
    const pickByCap = (cap: 'chat' | 'embedding' | 'rerank') =>
      models.find((m) => {
        const caps = Array.isArray(m.capabilities) && m.capabilities.length > 0 ? m.capabilities : ['chat'];
        return Boolean(m.id?.trim()) && caps.includes(cap);
      })?.id?.trim();

    const chatModel = pickByCap('chat');
    const embedModel = pickByCap('embedding');
    const rerankModel = pickByCap('rerank');

    const boundScenes: string[] = [];
    const targetPairs: Array<{ scene: string; model: string | undefined; force: boolean }> = [
      { scene: 'chat_reply', model: chatModel, force: forceOverwriteChatReply },
      { scene: 'intent_router', model: chatModel, force: forceOverwriteChatReply },
      { scene: 'agent_copilot', model: chatModel, force: false },
      { scene: 'auto_analysis', model: chatModel, force: false },
      { scene: 'faq_generation', model: chatModel, force: false },
      { scene: 'lead_extraction', model: chatModel, force: false },
      { scene: 'embedding', model: embedModel, force: false },
      { scene: 'rerank', model: rerankModel, force: false },
    ];

    for (const item of targetPairs) {
      if (!item.model) continue;
      // Ensure the default route row exists even on older DBs before binding
      const existing = await this.db.pool.query(
        `SELECT id, primary_provider_id, primary_model, enabled
         FROM ai_scene_routes
         WHERE tenant_id = $1 AND site_id IS NULL AND scene = $2
         LIMIT 1`,
        [DEFAULT_TENANT_ID, item.scene],
      );
      if (!existing.rows[0]) {
        await this.db.pool.query(
          `INSERT INTO ai_scene_routes (
             tenant_id, site_id, scene, primary_provider_id, primary_model, enabled
           ) VALUES ($1, NULL, $2, $3, $4, TRUE)`,
          [DEFAULT_TENANT_ID, item.scene, providerId, item.model],
        );
        boundScenes.push(item.scene);
        continue;
      }
      const row = existing.rows[0];
      const isUnbound =
        !row.primary_provider_id || !row.primary_model || !String(row.primary_model).trim();
      if (item.force || (Boolean(row.enabled) && isUnbound)) {
        await this.db.pool.query(
          `UPDATE ai_scene_routes
           SET primary_provider_id = $1, primary_model = $2,
               enabled = CASE WHEN $3 THEN TRUE ELSE enabled END,
               updated_at = NOW()
           WHERE id = $4`,
          [providerId, item.model, item.force, row.id],
        );
        boundScenes.push(item.scene);
      }
    }
    return boundScenes;
  }

  @RequireScopes('ops:write')
  @Post('providers')
  async createProvider(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = createProviderSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const urlCheck = this.crypto.validateExternalUrl(d.baseUrl);
    if (!urlCheck.ok) throw new BadRequestException(urlCheck.reason);

    const trimmedKey = d.apiKey.trim();
    const encKey = trimmedKey ? this.crypto.encrypt(trimmedKey) : '';
    const maskedKey = trimmedKey ? this.crypto.maskSecret(trimmedKey) : '未设置(免密钥)';
    const encHeaders = d.extraHeaders ? this.crypto.encrypt(JSON.stringify(d.extraHeaders)) : null;
    const normalizedModels = d.models.map((m) => ({
      id: m.id.trim(),
      label: m.label?.trim() || m.id.trim(),
      capabilities: m.capabilities,
    }));

    const res = await this.db.pool.query(
      `INSERT INTO ai_providers (
         tenant_id, name, provider_type, base_url, api_key_enc, api_key_masked,
         models_json, extra_headers_enc, timeout_ms, max_retries, enabled
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11)
       RETURNING *`,
      [
        DEFAULT_TENANT_ID,
        d.name.trim(),
        d.providerType,
        urlCheck.normalized,
        encKey,
        maskedKey,
        JSON.stringify(normalizedModels),
        encHeaders,
        d.timeoutMs,
        d.maxRetries,
        d.enabled,
      ],
    );

    const providerCallable =
      d.enabled && (d.providerType === 'openai_compatible' || Boolean(trimmedKey));
    const autoBoundScenes = providerCallable
      ? await this.autoBindUnboundRoutes(String(res.rows[0].id), normalizedModels, false)
      : [];

    await this.ai.invalidateCache(DEFAULT_TENANT_ID);
    await this.audit.log({
      actor: req.actor,
      action: 'ai.provider.create',
      resourceType: 'ai_provider',
      resourceId: String(res.rows[0].id),
      summary: `新增 AI 供应商「${d.name}」(${d.providerType})${
        autoBoundScenes.length > 0 ? ` · 已自动绑定 ${autoBoundScenes.join(', ')}` : ''
      }`,
    });

    return { item: formatProvider(res.rows[0]), autoBoundScenes };
  }

  @RequireScopes('ops:write')
  @Patch('providers/:id')
  async updateProvider(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const parsed = updateProviderSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const cur = await this.db.pool.query(
      `SELECT * FROM ai_providers WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!cur.rows[0]) throw new NotFoundException('AI provider not found');
    const row = cur.rows[0];

    let nextBaseUrl = row.base_url as string;
    if (d.baseUrl !== undefined) {
      const urlCheck = this.crypto.validateExternalUrl(d.baseUrl);
      if (!urlCheck.ok) throw new BadRequestException(urlCheck.reason);
      nextBaseUrl = urlCheck.normalized!;
    }

    let nextEncKey = row.api_key_enc as string;
    let nextMasked = row.api_key_masked as string;
    if (d.apiKey && !d.apiKey.includes('****')) {
      nextEncKey = this.crypto.encrypt(d.apiKey.trim());
      nextMasked = this.crypto.maskSecret(d.apiKey.trim());
    }

    const nextHeaders =
      d.extraHeaders !== undefined
        ? this.crypto.encrypt(JSON.stringify(d.extraHeaders))
        : row.extra_headers_enc;

    const nextModels =
      d.models !== undefined
        ? d.models.map((m) => ({
            id: m.id.trim(),
            label: m.label?.trim() || m.id.trim(),
            capabilities: m.capabilities,
          }))
        : row.models_json;

    const res = await this.db.pool.query(
      `UPDATE ai_providers
       SET name = $1, provider_type = $2, base_url = $3, api_key_enc = $4, api_key_masked = $5,
           models_json = $6::jsonb, extra_headers_enc = $7, timeout_ms = $8, max_retries = $9,
           enabled = $10, updated_at = NOW()
       WHERE id = $11 AND tenant_id = $12
       RETURNING *`,
      [
        d.name?.trim() ?? row.name,
        d.providerType ?? row.provider_type,
        nextBaseUrl,
        nextEncKey,
        nextMasked,
        JSON.stringify(nextModels),
        nextHeaders,
        d.timeoutMs ?? row.timeout_ms,
        d.maxRetries ?? row.max_retries,
        d.enabled ?? row.enabled,
        id,
        DEFAULT_TENANT_ID,
      ],
    );

    const effectiveModels = Array.isArray(nextModels)
      ? (nextModels as Array<{ id: string; label?: string; capabilities?: string[] }>)
      : [];
    const updatedCallable =
      Boolean(res.rows[0].enabled) &&
      (String(res.rows[0].provider_type) === 'openai_compatible' || Boolean(res.rows[0].api_key_enc));
    const autoBoundScenes = updatedCallable
      ? await this.autoBindUnboundRoutes(id, effectiveModels, false)
      : [];

    await this.ai.invalidateCache(DEFAULT_TENANT_ID);
    await this.audit.log({
      actor: req.actor,
      action: 'ai.provider.update',
      resourceType: 'ai_provider',
      resourceId: id,
      summary: `更新 AI 供应商「${res.rows[0].name}」配置`,
    });

    return { item: formatProvider(res.rows[0]), autoBoundScenes };
  }

  @RequireScopes('ops:write')
  @Post('providers/:id/bind-default')
  async bindProviderAsDefault(
    @Param('id') id: string,
    @Body() body: { model?: string },
    @Req() req: AuthenticatedRequest,
  ) {
    const cur = await this.db.pool.query(
      `SELECT id, name, provider_type, api_key_enc, models_json, enabled FROM ai_providers WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!cur.rows[0]) throw new NotFoundException('AI provider not found');
    const row = cur.rows[0];
    if (!row.enabled) {
      throw new BadRequestException('该供应商当前已停用，请先启用后再设为默认对话模型');
    }
    if (String(row.provider_type) !== 'openai_compatible' && !String(row.api_key_enc || '').trim()) {
      throw new BadRequestException('该供应商尚未配置 API Key，请先填写密钥后再设为默认对话模型');
    }
    const rawModels = Array.isArray(row.models_json)
      ? (row.models_json as Array<{ id: string; label?: string; capabilities?: string[] }>)
      : [];
    const chosenModel =
      body?.model?.trim() ||
      rawModels.find((m) => {
        const caps = Array.isArray(m.capabilities) && m.capabilities.length > 0 ? m.capabilities : ['chat'];
        return Boolean(m.id?.trim()) && caps.includes('chat');
      })?.id?.trim();
    if (!chosenModel) {
      throw new BadRequestException('该供应商尚未配置支持「对话 (chat)」能力的模型，请先添加或拉取对话模型');
    }

    const modelsWithChosenFirst = [
      { id: chosenModel, capabilities: ['chat'] },
      ...rawModels.filter((m) => m.id !== chosenModel),
    ];
    const boundScenes = await this.autoBindUnboundRoutes(id, modelsWithChosenFirst, true);
    await this.ai.invalidateCache(DEFAULT_TENANT_ID);
    await this.audit.log({
      actor: req.actor,
      action: 'ai.provider.bind_default',
      resourceType: 'ai_provider',
      resourceId: id,
      summary: `将「${row.name} / ${chosenModel}」设为在线 Agent 客服默认主模型`,
    });
    return { ok: true, providerName: row.name, model: chosenModel, boundScenes };
  }

  @RequireScopes('ops:write')
  @Delete('providers/:id')
  async deleteProvider(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const res = await this.db.pool.query(
      `DELETE FROM ai_providers WHERE id = $1 AND tenant_id = $2 RETURNING id, name`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('AI provider not found');
    await this.ai.invalidateCache(DEFAULT_TENANT_ID);
    await this.audit.log({
      actor: req.actor,
      action: 'ai.provider.delete',
      resourceType: 'ai_provider',
      resourceId: id,
      summary: `删除 AI 供应商「${res.rows[0].name}」`,
    });
    return { deleted: true, id };
  }

  @RequireScopes('ops:write')
  @Post('providers/:id/test')
  async testProvider(
    @Param('id') id: string,
    @Body() body: { testModel?: string },
    @Req() req: AuthenticatedRequest,
  ) {
    const cur = await this.db.pool.query(
      `SELECT id, name, models_json FROM ai_providers WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!cur.rows[0]) throw new NotFoundException('AI provider not found');

    const models = Array.isArray(cur.rows[0].models_json) ? cur.rows[0].models_json : [];
    const defaultChatModel =
      body?.testModel ||
      (models.find((m: { capabilities?: string[] }) => (m.capabilities || []).includes('chat'))?.id as
        | string
        | undefined);

    const result = await this.ai.testProvider(DEFAULT_TENANT_ID, id, defaultChatModel);
    await this.db.pool.query(
      `UPDATE ai_providers
       SET health_status = $1, last_latency_ms = $2, last_error = $3, last_tested_at = NOW(), updated_at = NOW()
       WHERE id = $4`,
      [
        result.ok ? 'healthy' : 'error',
        result.latencyMs ?? null,
        result.ok ? null : (result.error || 'Unknown error').slice(0, 400),
        id,
      ],
    );

    await this.audit.log({
      actor: req.actor,
      action: 'ai.provider.test',
      resourceType: 'ai_provider',
      resourceId: id,
      summary: `探活 AI 供应商「${cur.rows[0].name}」：${result.ok ? '成功' : '失败'}`,
      meta: { latencyMs: result.latencyMs, ok: result.ok },
    });

    return { id, name: cur.rows[0].name, ...result };
  }

  @RequireScopes('ops:write')
  @Post('providers/:id/fetch-models')
  async fetchModels(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const cur = await this.db.pool.query(
      `SELECT id, name, provider_type, api_key_enc, enabled FROM ai_providers WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!cur.rows[0]) throw new NotFoundException('AI provider not found');

    const result = await this.ai.fetchModels(DEFAULT_TENANT_ID, id);
    let autoBoundScenes: string[] = [];
    if (result.ok && result.models.length > 0) {
      await this.db.pool.query(
        `UPDATE ai_providers SET models_json = $1::jsonb, updated_at = NOW() WHERE id = $2`,
        [JSON.stringify(result.models), id],
      );
      const isCallable =
        Boolean(cur.rows[0].enabled) &&
        (String(cur.rows[0].provider_type) === 'openai_compatible' ||
          Boolean(cur.rows[0].api_key_enc));
      if (isCallable) {
        autoBoundScenes = await this.autoBindUnboundRoutes(id, result.models, false);
      }
      await this.ai.invalidateCache(DEFAULT_TENANT_ID);
      await this.audit.log({
        actor: req.actor,
        action: 'ai.provider.fetch_models',
        resourceType: 'ai_provider',
        resourceId: id,
        summary: `从「${cur.rows[0].name}」拉取了 ${result.models.length} 个模型${
          autoBoundScenes.length > 0 ? ` · 自动绑定 ${autoBoundScenes.join(', ')}` : ''
        }`,
      });
    }
    return { id, ...result, autoBoundScenes };
  }

  @RequireScopes('read')
  @Get('routes')
  async listRoutes(@Query('siteId') rawSiteId?: string) {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const siteId =
      rawSiteId && rawSiteId !== 'default' && rawSiteId !== 'all' && uuidRe.test(rawSiteId)
        ? rawSiteId
        : null;

    const params: unknown[] = [DEFAULT_TENANT_ID];
    let filter = 'r.tenant_id = $1';
    if (siteId) {
      params.push(siteId);
      filter += ` AND (r.site_id = $${params.length} OR r.site_id IS NULL)`;
    } else {
      filter += ' AND r.site_id IS NULL';
    }

    const res = await this.db.pool.query(
      `SELECT r.*,
              pp.name AS primary_provider_name,
              fp.name AS fallback_provider_name
       FROM ai_scene_routes r
       LEFT JOIN ai_providers pp ON pp.id = r.primary_provider_id
       LEFT JOIN ai_providers fp ON fp.id = r.fallback_provider_id
       WHERE ${filter}
       ORDER BY r.scene ASC, r.site_id NULLS FIRST`,
      params,
    );

    const defaultByScene = new Map<string, Record<string, unknown>>();
    const overrideByScene = new Map<string, Record<string, unknown>>();
    for (const r of res.rows) {
      if (r.site_id) overrideByScene.set(String(r.scene), r);
      else defaultByScene.set(String(r.scene), r);
    }

    const formatRoute = (r: Record<string, unknown>, isOverride: boolean) => ({
      id: r.id,
      siteId: r.site_id,
      isOverride,
      scene: r.scene,
      primaryProviderId: r.primary_provider_id,
      primaryProviderName: r.primary_provider_name || null,
      primaryModel: r.primary_model || null,
      fallbackProviderId: r.fallback_provider_id,
      fallbackProviderName: r.fallback_provider_name || null,
      fallbackModel: r.fallback_model || null,
      temperature: Number(r.temperature ?? 0.2),
      maxTokens: Number(r.max_tokens ?? 1024),
      timeoutMs: Number(r.timeout_ms ?? 20000),
      dailyTokenLimit: r.daily_token_limit !== null ? Number(r.daily_token_limit) : null,
      enabled: Boolean(r.enabled),
      updatedAt: r.updated_at,
    });

    const items = SCENE_LIST.map((scene) => {
      const ov = siteId ? overrideByScene.get(scene) : undefined;
      const def = defaultByScene.get(scene);
      if (ov) return formatRoute(ov, true);
      if (def) return formatRoute(def, false);
      return {
        id: `virtual-${scene}`,
        siteId: null,
        isOverride: false,
        scene,
        primaryProviderId: null,
        primaryProviderName: null,
        primaryModel: null,
        fallbackProviderId: null,
        fallbackProviderName: null,
        fallbackModel: null,
        temperature: 0.2,
        maxTokens: 1024,
        timeoutMs: 20000,
        dailyTokenLimit: null,
        enabled: true,
        updatedAt: null,
      };
    });

    return { scopeSiteId: siteId, items };
  }

  @RequireScopes('ops:write')
  @Delete('routes/:scene')
  async deleteSiteRouteOverride(
    @Param('scene') scene: string,
    @Query('siteId') siteId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!(SCENE_LIST as readonly string[]).includes(scene)) {
      throw new BadRequestException(`Unsupported scene: ${scene}`);
    }
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!siteId || !uuidRe.test(siteId)) {
      throw new BadRequestException('必须指定有效的 siteId 才能移除单站覆写并恢复全局默认继承');
    }

    const res = await this.db.pool.query(
      `DELETE FROM ai_scene_routes
       WHERE tenant_id = $1 AND scene = $2 AND site_id = $3
       RETURNING id`,
      [DEFAULT_TENANT_ID, scene, siteId],
    );
    await this.ai.invalidateCache(DEFAULT_TENANT_ID);
    await this.audit.log({
      actor: req.actor,
      action: 'ai.route.reset_site_override',
      resourceType: 'ai_scene_route',
      resourceId: scene,
      summary: `移除站点 ${siteId} 的场景路由「${scene}」覆写，恢复继承租户默认`,
    });

    return { reset: true, deleted: (res.rowCount ?? 0) > 0, scene, siteId };
  }

  @RequireScopes('ops:write')
  @Put('routes/:scene')
  async upsertRoute(
    @Param('scene') scene: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!(SCENE_LIST as readonly string[]).includes(scene)) {
      throw new BadRequestException(`Unsupported scene: ${scene}`);
    }
    const parsed = updateRouteSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const siteId = d.siteId || null;

    const existing = await this.db.pool.query(
      `SELECT * FROM ai_scene_routes
       WHERE tenant_id = $1 AND scene = $2 AND site_id IS NOT DISTINCT FROM $3`,
      [DEFAULT_TENANT_ID, scene, siteId],
    );

    let res;
    if (existing.rows[0]) {
      const row = existing.rows[0];
      res = await this.db.pool.query(
        `UPDATE ai_scene_routes
         SET primary_provider_id = $1, primary_model = $2,
             fallback_provider_id = $3, fallback_model = $4,
             temperature = $5, max_tokens = $6, timeout_ms = $7,
             daily_token_limit = $8, enabled = $9, updated_at = NOW()
         WHERE id = $10
         RETURNING *`,
        [
          d.primaryProviderId !== undefined ? d.primaryProviderId : row.primary_provider_id,
          d.primaryModel !== undefined ? d.primaryModel : row.primary_model,
          d.fallbackProviderId !== undefined ? d.fallbackProviderId : row.fallback_provider_id,
          d.fallbackModel !== undefined ? d.fallbackModel : row.fallback_model,
          d.temperature ?? row.temperature,
          d.maxTokens ?? row.max_tokens,
          d.timeoutMs ?? row.timeout_ms,
          d.dailyTokenLimit !== undefined ? d.dailyTokenLimit : row.daily_token_limit,
          d.enabled ?? row.enabled,
          row.id,
        ],
      );
    } else {
      res = await this.db.pool.query(
        `INSERT INTO ai_scene_routes (
           tenant_id, site_id, scene, primary_provider_id, primary_model,
           fallback_provider_id, fallback_model, temperature, max_tokens, timeout_ms,
           daily_token_limit, enabled
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING *`,
        [
          DEFAULT_TENANT_ID,
          siteId,
          scene,
          d.primaryProviderId ?? null,
          d.primaryModel ?? null,
          d.fallbackProviderId ?? null,
          d.fallbackModel ?? null,
          d.temperature ?? 0.2,
          d.maxTokens ?? 1024,
          d.timeoutMs ?? 20000,
          d.dailyTokenLimit ?? null,
          d.enabled ?? true,
        ],
      );
    }

    await this.ai.invalidateCache(DEFAULT_TENANT_ID);
    await this.audit.log({
      actor: req.actor,
      action: 'ai.route.update',
      resourceType: 'ai_scene_route',
      resourceId: scene,
      summary: `更新场景路由「${scene}」→ ${d.primaryModel || '未指定模型'}`,
    });

    return { item: res.rows[0] };
  }

  @RequireScopes('read')
  @Get('usage')
  async getUsage(@Query('range') range = '7d', @Query('siteId') rawSiteId?: string) {
    const days = range === '30d' ? 30 : range === '1d' ? 1 : 7;
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const siteId = rawSiteId && rawSiteId !== 'all' && uuidRe.test(rawSiteId) ? rawSiteId : null;

    const rangeParams = siteId ? [DEFAULT_TENANT_ID, days, siteId] : [DEFAULT_TENANT_ID, days];
    const rangeSiteCond = siteId ? ` AND site_id = $3` : '';
    const recentParams = siteId ? [DEFAULT_TENANT_ID, siteId] : [DEFAULT_TENANT_ID];
    const recentSiteCond = siteId ? ` AND site_id = $2` : '';

    const [summaryRes, bySceneRes, recentRes] = await Promise.all([
      this.db.pool.query(
        `SELECT
           COUNT(*)::int AS total_calls,
           COUNT(*) FILTER (WHERE status IN ('ok', 'fallback_ok'))::int AS success_calls,
           COUNT(*) FILTER (WHERE status = 'fallback_ok')::int AS fallback_calls,
           COUNT(*) FILTER (WHERE status = 'error')::int AS error_calls,
           COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens,
           COALESCE(ROUND(AVG(latency_ms)), 0)::int AS avg_latency_ms
         FROM ai_usage_logs
         WHERE tenant_id = $1 AND created_at >= NOW() - ($2 || ' days')::interval${rangeSiteCond}`,
        rangeParams,
      ),
      this.db.pool.query(
        `SELECT
           scene,
           COUNT(*)::int AS calls,
           COALESCE(SUM(total_tokens), 0)::bigint AS tokens,
           COALESCE(ROUND(AVG(latency_ms)), 0)::int AS avg_latency_ms
         FROM ai_usage_logs
         WHERE tenant_id = $1 AND created_at >= NOW() - ($2 || ' days')::interval${rangeSiteCond}
         GROUP BY scene
         ORDER BY calls DESC`,
        rangeParams,
      ),
      this.db.pool.query(
        `SELECT id, site_id, scene, provider_name, model, prompt_tokens, completion_tokens, total_tokens,
                latency_ms, status, error_code, created_at
         FROM ai_usage_logs
         WHERE tenant_id = $1${recentSiteCond}
         ORDER BY created_at DESC
         LIMIT 30`,
        recentParams,
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    const totalCalls = Number(s.total_calls ?? 0);
    const successCalls = Number(s.success_calls ?? 0);

    return {
      range,
      summary: {
        totalCalls,
        successRatePct: totalCalls > 0 ? Number(((successCalls / totalCalls) * 100).toFixed(1)) : 100,
        fallbackCalls: Number(s.fallback_calls ?? 0),
        errorCalls: Number(s.error_calls ?? 0),
        totalTokens: Number(s.total_tokens ?? 0),
        avgLatencyMs: Number(s.avg_latency_ms ?? 0),
      },
      byScene: bySceneRes.rows.map((r) => ({
        scene: r.scene,
        calls: Number(r.calls),
        tokens: Number(r.tokens),
        avgLatencyMs: Number(r.avg_latency_ms),
      })),
      recent: recentRes.rows.map((r) => ({
        id: r.id,
        scene: r.scene,
        providerName: r.provider_name,
        model: r.model,
        promptTokens: Number(r.prompt_tokens),
        completionTokens: Number(r.completion_tokens),
        totalTokens: Number(r.total_tokens),
        latencyMs: Number(r.latency_ms),
        status: r.status,
        errorCode: r.error_code,
        createdAt: r.created_at,
      })),
    };
  }
}
