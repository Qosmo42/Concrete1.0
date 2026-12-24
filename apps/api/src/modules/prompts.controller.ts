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
import crypto from 'node:crypto';
import { z } from 'zod';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { AuditService } from '../common/audit.service.js';
import { AiClientService } from '../infra/ai-client.service.js';
import { RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';
import {
  normalizeChatMode,
  normalizeMarketingConfig,
} from '../lib/marketing-defaults.js';
import {
  AgentPromptProfile,
  normalizePromptCategory,
  normalizePromptVariables,
  SUPPORTED_PROMPT_VARIABLES,
} from '../lib/prompt-defaults.js';
import { PromptsService } from './prompts.service.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const variablesSchema = z
  .object({
    phoneGuideEnabled: z.boolean().optional(),
    phoneGuideLevel: z.enum(['gentle', 'balanced', 'proactive']).optional(),
    leadTriggerTiming: z.enum(['inherit', 'first_turn', 'after_answer', 'intent_or_turn2']).optional(),
    maxReplyChars: z.number().int().min(80).max(1500).optional(),
    objectionHandling: z.string().max(1500).optional(),
    valueHookOverride: z.string().max(200).optional(),
    slaTextOverride: z.string().max(120).optional(),
    temperature: z.number().min(0).max(1.5).nullable().optional(),
  })
  .optional();

const createPromptSchema = z.object({
  name: z.string().min(1).max(120),
  slug: z.string().max(80).optional(),
  category: z.enum(['hybrid', 'marketing', 'service', 'custom']).default('hybrid'),
  description: z.string().max(500).default(''),
  siteIds: z.array(z.string().uuid()).default([]),
  isDefault: z.boolean().default(false),
  enabled: z.boolean().default(true),
  rolePrompt: z.string().max(6000).default(''),
  knowledgePrompt: z.string().max(6000).default(''),
  leadGuidePrompt: z.string().max(6000).default(''),
  guardrailPrompt: z.string().max(6000).default(''),
  outputStylePrompt: z.string().max(4000).default(''),
  variables: variablesSchema,
  changeNote: z.string().max(200).default('新建提示词模板'),
});

const updatePromptSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  category: z.enum(['hybrid', 'marketing', 'service', 'custom']).optional(),
  description: z.string().max(500).optional(),
  siteIds: z.array(z.string().uuid()).optional(),
  isDefault: z.boolean().optional(),
  enabled: z.boolean().optional(),
  rolePrompt: z.string().max(6000).optional(),
  knowledgePrompt: z.string().max(6000).optional(),
  leadGuidePrompt: z.string().max(6000).optional(),
  guardrailPrompt: z.string().max(6000).optional(),
  outputStylePrompt: z.string().max(4000).optional(),
  variables: variablesSchema,
  changeNote: z.string().max(200).optional(),
});

const bindSitesSchema = z.object({
  siteIds: z.array(z.string().uuid()),
});

const rollbackSchema = z.object({
  revisionId: z.string().uuid(),
});

const previewAndTestSchema = z.object({
  promptId: z.string().uuid().optional(),
  siteId: z.string().uuid().optional(),
  message: z.string().min(1).max(2000),
  chatMode: z.enum(['service', 'marketing', 'hybrid']).optional(),
  leadCaptured: z.boolean().default(false),
  turnCount: z.number().int().min(1).max(50).default(1),
  currentUrl: z.string().max(500).optional(),
  dryRunOnly: z.boolean().default(false),
  history: z
    .array(
      z.object({
        sender: z.enum(['visitor', 'ai', 'agent']),
        content: z.string().max(2000),
      }),
    )
    .max(12)
    .default([]),
  draft: z
    .object({
      name: z.string().max(120).optional(),
      category: z.enum(['hybrid', 'marketing', 'service', 'custom']).optional(),
      rolePrompt: z.string().max(6000).optional(),
      knowledgePrompt: z.string().max(6000).optional(),
      leadGuidePrompt: z.string().max(6000).optional(),
      guardrailPrompt: z.string().max(6000).optional(),
      outputStylePrompt: z.string().max(4000).optional(),
      variables: variablesSchema,
    })
    .optional(),
});

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const rand = crypto.randomBytes(3).toString('hex');
  return base ? `${base}-${rand}` : `prompt-${rand}`;
}

@ApiTags('prompts')
@Controller('v1/prompts')
export class PromptsController {
  constructor(
    private readonly db: DatabaseService,
    private readonly promptsService: PromptsService,
    private readonly ai: AiClientService,
    private readonly audit: AuditService,
  ) {}

  private async loadSiteMaps() {
    const sitesRes = await this.db.pool.query(
      `SELECT id, name, theme_json, prompt_id FROM sites WHERE tenant_id = $1 ORDER BY created_at ASC`,
      [DEFAULT_TENANT_ID],
    );
    const siteNameMap = new Map<string, string>();
    const boundSitesByPrompt = new Map<string, Array<{ id: string; name: string }>>();
    for (const s of sitesRes.rows) {
      const id = String(s.id);
      const theme = (s.theme_json || {}) as Record<string, unknown>;
      const label = String(theme.shortName || s.name);
      siteNameMap.set(id, label);
      if (s.prompt_id) {
        const pid = String(s.prompt_id);
        const list = boundSitesByPrompt.get(pid) || [];
        list.push({ id, name: String(s.name) });
        boundSitesByPrompt.set(pid, list);
      }
    }
    return { siteNameMap, boundSitesByPrompt };
  }

  @RequireScopes('read')
  @Get('meta')
  async getMeta(@Query('siteId') rawSiteId?: string) {
    const siteId = rawSiteId && rawSiteId !== 'all' && UUID_RE.test(rawSiteId) ? rawSiteId : null;
    const readiness = await this.promptsService.resolveRuntimeReadiness(siteId);
    return {
      variables: SUPPORTED_PROMPT_VARIABLES,
      readiness,
    };
  }

  @RequireScopes('read')
  @Get()
  async listPrompts(
    @Query('siteId') rawSiteId?: string,
    @Query('scopeMode') scopeMode = 'effective',
    @Query('category') category?: string,
  ) {
    const siteId =
      rawSiteId === 'global'
        ? 'global'
        : rawSiteId && rawSiteId !== 'all' && UUID_RE.test(rawSiteId)
          ? rawSiteId
          : null;

    const params: unknown[] = [DEFAULT_TENANT_ID];
    let where = `tenant_id = $1`;
    if (siteId === 'global' || (siteId && scopeMode === 'global')) {
      where += ` AND cardinality(site_ids) = 0`;
    } else if (siteId && scopeMode === 'exclusive') {
      params.push(siteId);
      where += ` AND $2::uuid = ANY(site_ids)`;
    } else if (siteId) {
      params.push(siteId);
      where += ` AND ($2::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)`;
    }

    if (category && ['hybrid', 'marketing', 'service', 'custom'].includes(category)) {
      params.push(category);
      where += ` AND category = $${params.length}`;
    }

    const [res, maps, readiness] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM agent_prompts
         WHERE ${where}
         ORDER BY is_default DESC, enabled DESC, updated_at DESC`,
        params,
      ),
      this.loadSiteMaps(),
      this.promptsService.resolveRuntimeReadiness(siteId && siteId !== 'global' ? siteId : null),
    ]);

    return {
      items: res.rows.map((r) =>
        this.promptsService.formatRow(r, maps.siteNameMap, maps.boundSitesByPrompt),
      ),
      variables: SUPPORTED_PROMPT_VARIABLES,
      readiness,
    };
  }

  @RequireScopes('read')
  @Get(':id')
  async getPrompt(@Param('id') id: string) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid prompt id');
    const [res, revRes, maps] = await Promise.all([
      this.db.pool.query(`SELECT * FROM agent_prompts WHERE id = $1 AND tenant_id = $2`, [
        id,
        DEFAULT_TENANT_ID,
      ]),
      this.db.pool.query(
        `SELECT id, version, change_note, snapshot_json, created_by, created_at
         FROM agent_prompt_revisions
         WHERE prompt_id = $1 AND tenant_id = $2
         ORDER BY version DESC, created_at DESC
         LIMIT 20`,
        [id, DEFAULT_TENANT_ID],
      ),
      this.loadSiteMaps(),
    ]);
    if (!res.rows[0]) throw new NotFoundException('Prompt not found');
    return {
      item: this.promptsService.formatRow(res.rows[0], maps.siteNameMap, maps.boundSitesByPrompt),
      revisions: revRes.rows.map((rv) => ({
        id: String(rv.id),
        version: Number(rv.version),
        changeNote: String(rv.change_note || ''),
        snapshot: rv.snapshot_json || {},
        createdBy: String(rv.created_by || 'admin'),
        createdAt: new Date(String(rv.created_at)).toISOString(),
      })),
    };
  }

  @RequireScopes('ops:write')
  @Post()
  async createPrompt(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = createPromptSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const category = normalizePromptCategory(d.category);
    const variables = normalizePromptVariables(d.variables, category);
    const slug = (d.slug?.trim() || slugify(d.name)).toLowerCase();
    const actorLabel = req.actor?.actorLabel || 'admin';

    if (d.isDefault && !d.enabled) {
      throw new BadRequestException('已停用的提示词模板不能设为全局默认，请先启用该模板');
    }
    if (d.isDefault && d.siteIds.length > 0) {
      throw new BadRequestException('全局默认提示词的适用范围必须为「全租户通用」');
    }

    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      if (d.isDefault) {
        await client.query(
          `UPDATE agent_prompts SET is_default = FALSE, updated_at = NOW() WHERE tenant_id = $1`,
          [DEFAULT_TENANT_ID],
        );
      }
      const inserted = await client.query(
        `INSERT INTO agent_prompts (
           tenant_id, name, slug, category, description, site_ids,
           is_default, is_builtin, enabled, version,
           role_prompt, knowledge_prompt, lead_guide_prompt, guardrail_prompt, output_style_prompt,
           variables_json, updated_by
         ) VALUES (
           $1, $2, $3, $4, $5, $6::uuid[],
           $7, FALSE, $8, 1,
           $9, $10, $11, $12, $13,
           $14::jsonb, $15
         )
         RETURNING *`,
        [
          DEFAULT_TENANT_ID,
          d.name.trim(),
          slug,
          category,
          d.description.trim(),
          d.siteIds,
          d.isDefault,
          d.enabled,
          d.rolePrompt.trim(),
          d.knowledgePrompt.trim(),
          d.leadGuidePrompt.trim(),
          d.guardrailPrompt.trim(),
          d.outputStylePrompt.trim(),
          JSON.stringify(variables),
          actorLabel,
        ],
      );
      const row = inserted.rows[0];
      await client.query(
        `INSERT INTO agent_prompt_revisions (
           tenant_id, prompt_id, version, change_note, snapshot_json, created_by
         ) VALUES ($1, $2, 1, $3, $4::jsonb, $5)`,
        [
          DEFAULT_TENANT_ID,
          row.id,
          d.changeNote || '新建提示词模板',
          JSON.stringify({
            name: row.name,
            category,
            description: row.description,
            rolePrompt: row.role_prompt,
            knowledgePrompt: row.knowledge_prompt,
            leadGuidePrompt: row.lead_guide_prompt,
            guardrailPrompt: row.guardrail_prompt,
            outputStylePrompt: row.output_style_prompt,
            variables,
          }),
          actorLabel,
        ],
      );
      await client.query('COMMIT');

      const maps = await this.loadSiteMaps();
      await this.audit.log({
        actor: req.actor,
        action: 'prompts.create',
        resourceType: 'agent_prompt',
        resourceId: String(row.id),
        summary: `新增提示词模板「${row.name}」`,
      });
      return {
        item: this.promptsService.formatRow(row, maps.siteNameMap, maps.boundSitesByPrompt),
      };
    } catch (err) {
      await client.query('ROLLBACK');
      if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === '23505') {
        throw new BadRequestException(`提示词标识「${slug}」已存在，请更换其他名称或标识`);
      }
      throw err;
    } finally {
      client.release();
    }
  }

  @RequireScopes('ops:write')
  @Patch(':id')
  async updatePrompt(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid prompt id');
    const parsed = updatePromptSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const actorLabel = req.actor?.actorLabel || 'admin';

    const curRes = await this.db.pool.query(
      `SELECT * FROM agent_prompts WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!curRes.rows[0]) throw new NotFoundException('Prompt not found');
    const cur = curRes.rows[0];

    const prevCategory = normalizePromptCategory(cur.category);
    const prevVariables = normalizePromptVariables(cur.variables_json, prevCategory);
    const nextCategory = normalizePromptCategory(d.category ?? cur.category);
    const nextVariables = normalizePromptVariables(
      d.variables !== undefined ? { ...prevVariables, ...d.variables } : cur.variables_json,
      nextCategory,
    );
    const nextName = d.name !== undefined ? d.name.trim() : String(cur.name);
    const nextDesc = d.description !== undefined ? d.description.trim() : String(cur.description || '');
    const nextSiteIds = d.siteIds !== undefined ? d.siteIds : (cur.site_ids as string[]);
    const nextIsDefault = d.isDefault !== undefined ? d.isDefault : Boolean(cur.is_default);
    const nextEnabled = d.enabled !== undefined ? d.enabled : Boolean(cur.enabled);
    const nextRole = d.rolePrompt !== undefined ? d.rolePrompt.trim() : String(cur.role_prompt || '');
    const nextKb = d.knowledgePrompt !== undefined ? d.knowledgePrompt.trim() : String(cur.knowledge_prompt || '');
    const nextLead = d.leadGuidePrompt !== undefined ? d.leadGuidePrompt.trim() : String(cur.lead_guide_prompt || '');
    const nextGuard = d.guardrailPrompt !== undefined ? d.guardrailPrompt.trim() : String(cur.guardrail_prompt || '');
    const nextStyle =
      d.outputStylePrompt !== undefined ? d.outputStylePrompt.trim() : String(cur.output_style_prompt || '');

    if (nextIsDefault && !nextEnabled) {
      throw new BadRequestException('已停用的提示词模板不能设为全局默认，请先启用该模板');
    }
    if (nextIsDefault && nextSiteIds.length > 0) {
      throw new BadRequestException('全局默认提示词的适用范围必须为「全租户通用」');
    }

    const variablesChanged = JSON.stringify(nextVariables) !== JSON.stringify(prevVariables);
    const contentChanged =
      nextName !== cur.name ||
      nextDesc !== (cur.description || '') ||
      nextCategory !== cur.category ||
      nextRole !== (cur.role_prompt || '') ||
      nextKb !== (cur.knowledge_prompt || '') ||
      nextLead !== (cur.lead_guide_prompt || '') ||
      nextGuard !== (cur.guardrail_prompt || '') ||
      nextStyle !== (cur.output_style_prompt || '') ||
      variablesChanged;
    const nextVersion = contentChanged ? Number(cur.version ?? 1) + 1 : Number(cur.version ?? 1);

    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      if (d.isDefault === true) {
        await client.query(
          `UPDATE agent_prompts SET is_default = FALSE, updated_at = NOW()
           WHERE tenant_id = $1 AND id != $2`,
          [DEFAULT_TENANT_ID, id],
        );
      }

      const upd = await client.query(
        `UPDATE agent_prompts
         SET name = $1, category = $2, description = $3, site_ids = $4::uuid[],
             is_default = $5, enabled = $6, version = $7,
             role_prompt = $8, knowledge_prompt = $9, lead_guide_prompt = $10,
             guardrail_prompt = $11, output_style_prompt = $12,
             variables_json = $13::jsonb, updated_by = $14, updated_at = NOW()
         WHERE id = $15 AND tenant_id = $16
         RETURNING *`,
        [
          nextName,
          nextCategory,
          nextDesc,
          nextSiteIds,
          nextIsDefault,
          nextEnabled,
          nextVersion,
          nextRole,
          nextKb,
          nextLead,
          nextGuard,
          nextStyle,
          JSON.stringify(nextVariables),
          actorLabel,
          id,
          DEFAULT_TENANT_ID,
        ],
      );
      const row = upd.rows[0];

      if (contentChanged) {
        await client.query(
          `INSERT INTO agent_prompt_revisions (
             tenant_id, prompt_id, version, change_note, snapshot_json, created_by
           ) VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
          [
            DEFAULT_TENANT_ID,
            id,
            nextVersion,
            d.changeNote?.trim() || `更新提示词至 v${nextVersion}`,
            JSON.stringify({
              name: nextName,
              category: nextCategory,
              description: nextDesc,
              rolePrompt: nextRole,
              knowledgePrompt: nextKb,
              leadGuidePrompt: nextLead,
              guardrailPrompt: nextGuard,
              outputStylePrompt: nextStyle,
              variables: nextVariables,
            }),
            actorLabel,
          ],
        );
      }

      await client.query('COMMIT');
      const maps = await this.loadSiteMaps();
      await this.audit.log({
        actor: req.actor,
        action: 'prompts.update',
        resourceType: 'agent_prompt',
        resourceId: id,
        summary: `更新提示词模板「${nextName}」至 v${nextVersion}`,
      });
      return {
        item: this.promptsService.formatRow(row, maps.siteNameMap, maps.boundSitesByPrompt),
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  @RequireScopes('ops:write')
  @Post(':id/duplicate')
  async duplicatePrompt(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid prompt id');
    const curRes = await this.db.pool.query(
      `SELECT * FROM agent_prompts WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!curRes.rows[0]) throw new NotFoundException('Prompt not found');
    const cur = curRes.rows[0];
    const copyName = `${String(cur.name).slice(0, 100)}（副本）`;
    const actorLabel = req.actor?.actorLabel || 'admin';

    const ins = await this.db.pool.query(
      `INSERT INTO agent_prompts (
         tenant_id, name, slug, category, description, site_ids,
         is_default, is_builtin, enabled, version,
         role_prompt, knowledge_prompt, lead_guide_prompt, guardrail_prompt, output_style_prompt,
         variables_json, updated_by
       ) VALUES (
         $1, $2, $3, $4, $5, $6::uuid[],
         FALSE, FALSE, TRUE, 1,
         $7, $8, $9, $10, $11,
         $12::jsonb, $13
       )
       RETURNING *`,
      [
        DEFAULT_TENANT_ID,
        copyName,
        slugify(copyName),
        cur.category,
        cur.description,
        cur.site_ids,
        cur.role_prompt,
        cur.knowledge_prompt,
        cur.lead_guide_prompt,
        cur.guardrail_prompt,
        cur.output_style_prompt,
        JSON.stringify(cur.variables_json || {}),
        actorLabel,
      ],
    );
    const row = ins.rows[0];
    await this.db.pool.query(
      `INSERT INTO agent_prompt_revisions (
         tenant_id, prompt_id, version, change_note, snapshot_json, created_by
       ) VALUES ($1, $2, 1, $3, $4::jsonb, $5)`,
      [
        DEFAULT_TENANT_ID,
        row.id,
        `复制自「${cur.name}」`,
        JSON.stringify({
          name: row.name,
          category: row.category,
          description: row.description,
          rolePrompt: row.role_prompt,
          knowledgePrompt: row.knowledge_prompt,
          leadGuidePrompt: row.lead_guide_prompt,
          guardrailPrompt: row.guardrail_prompt,
          outputStylePrompt: row.output_style_prompt,
          variables: row.variables_json || {},
        }),
        actorLabel,
      ],
    );
    const maps = await this.loadSiteMaps();
    await this.audit.log({
      actor: req.actor,
      action: 'prompts.duplicate',
      resourceType: 'agent_prompt',
      resourceId: String(row.id),
      summary: `复制提示词模板「${cur.name}」→「${copyName}」`,
    });
    return {
      item: this.promptsService.formatRow(row, maps.siteNameMap, maps.boundSitesByPrompt),
    };
  }

  @RequireScopes('ops:write')
  @Post(':id/bind-sites')
  async bindSites(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid prompt id');
    const parsed = bindSitesSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const curRes = await this.db.pool.query(
      `SELECT * FROM agent_prompts WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!curRes.rows[0]) throw new NotFoundException('Prompt not found');

    const targetIds = parsed.data.siteIds;
    if (targetIds.length > 0 && !Boolean(curRes.rows[0].enabled)) {
      throw new BadRequestException('该提示词模板当前已停用，请先启用后再绑定到站点');
    }
    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      // Unbind sites previously bound to this prompt that are no longer selected
      if (targetIds.length > 0) {
        await client.query(
          `UPDATE sites SET prompt_id = NULL, updated_at = NOW()
           WHERE tenant_id = $1 AND prompt_id = $2 AND NOT (id = ANY($3::uuid[]))`,
          [DEFAULT_TENANT_ID, id, targetIds],
        );
        await client.query(
          `UPDATE sites SET prompt_id = $2, updated_at = NOW()
           WHERE tenant_id = $1 AND id = ANY($3::uuid[])`,
          [DEFAULT_TENANT_ID, id, targetIds],
        );
      } else {
        await client.query(
          `UPDATE sites SET prompt_id = NULL, updated_at = NOW()
           WHERE tenant_id = $1 AND prompt_id = $2`,
          [DEFAULT_TENANT_ID, id],
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const maps = await this.loadSiteMaps();
    await this.audit.log({
      actor: req.actor,
      action: 'prompts.bind_sites',
      resourceType: 'agent_prompt',
      resourceId: id,
      summary: `更新提示词「${curRes.rows[0].name}」绑定站点（共 ${targetIds.length} 个站点）`,
    });
    return {
      item: this.promptsService.formatRow(curRes.rows[0], maps.siteNameMap, maps.boundSitesByPrompt),
    };
  }

  @RequireScopes('ops:write')
  @Post(':id/rollback')
  async rollbackPrompt(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid prompt id');
    const parsed = rollbackSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const actorLabel = req.actor?.actorLabel || 'admin';

    const [curRes, revRes] = await Promise.all([
      this.db.pool.query(`SELECT * FROM agent_prompts WHERE id = $1 AND tenant_id = $2`, [
        id,
        DEFAULT_TENANT_ID,
      ]),
      this.db.pool.query(
        `SELECT * FROM agent_prompt_revisions WHERE id = $1 AND prompt_id = $2 AND tenant_id = $3`,
        [parsed.data.revisionId, id, DEFAULT_TENANT_ID],
      ),
    ]);
    if (!curRes.rows[0]) throw new NotFoundException('Prompt not found');
    if (!revRes.rows[0]) throw new NotFoundException('Revision not found');

    const cur = curRes.rows[0];
    const snap = (revRes.rows[0].snapshot_json || {}) as Record<string, unknown>;
    const nextVersion = Number(cur.version ?? 1) + 1;
    const category = normalizePromptCategory(snap.category ?? cur.category);
    const variables = normalizePromptVariables(snap.variables ?? cur.variables_json, category);
    const restoredName = String(snap.name || cur.name);
    const restoredDesc = String(snap.description ?? cur.description ?? '');
    const restoredRole = String(snap.rolePrompt ?? '');
    const restoredKb = String(snap.knowledgePrompt ?? '');
    const restoredLead = String(snap.leadGuidePrompt ?? '');
    const restoredGuard = String(snap.guardrailPrompt ?? '');
    const restoredStyle = String(snap.outputStylePrompt ?? '');

    const client = await this.db.pool.connect();
    let updRow: Record<string, unknown>;
    try {
      await client.query('BEGIN');
      const upd = await client.query(
        `UPDATE agent_prompts
         SET name = $1, category = $2, description = $3, version = $4,
             role_prompt = $5, knowledge_prompt = $6, lead_guide_prompt = $7,
             guardrail_prompt = $8, output_style_prompt = $9, variables_json = $10::jsonb,
             updated_by = $11, updated_at = NOW()
         WHERE id = $12 AND tenant_id = $13
         RETURNING *`,
        [
          restoredName,
          category,
          restoredDesc,
          nextVersion,
          restoredRole,
          restoredKb,
          restoredLead,
          restoredGuard,
          restoredStyle,
          JSON.stringify(variables),
          actorLabel,
          id,
          DEFAULT_TENANT_ID,
        ],
      );
      updRow = upd.rows[0];

      await client.query(
        `INSERT INTO agent_prompt_revisions (
           tenant_id, prompt_id, version, change_note, snapshot_json, created_by
         ) VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
        [
          DEFAULT_TENANT_ID,
          id,
          nextVersion,
          `回滚至 v${revRes.rows[0].version}`,
          JSON.stringify({
            name: restoredName,
            category,
            description: restoredDesc,
            rolePrompt: restoredRole,
            knowledgePrompt: restoredKb,
            leadGuidePrompt: restoredLead,
            guardrailPrompt: restoredGuard,
            outputStylePrompt: restoredStyle,
            variables,
          }),
          actorLabel,
        ],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const maps = await this.loadSiteMaps();
    await this.audit.log({
      actor: req.actor,
      action: 'prompts.rollback',
      resourceType: 'agent_prompt',
      resourceId: id,
      summary: `将提示词「${updRow.name}」回滚至 v${revRes.rows[0].version}（生成 v${nextVersion}）`,
    });
    return {
      item: this.promptsService.formatRow(updRow, maps.siteNameMap, maps.boundSitesByPrompt),
    };
  }

  @RequireScopes('ops:write')
  @Delete(':id')
  async deletePrompt(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid prompt id');
    const res = await this.db.pool.query(
      `DELETE FROM agent_prompts WHERE id = $1 AND tenant_id = $2 RETURNING id, name, is_default`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('Prompt not found');

    // If deleted prompt was default, promote the earliest enabled global prompt to default
    if (res.rows[0].is_default) {
      await this.db.pool.query(
        `UPDATE agent_prompts
         SET is_default = TRUE, updated_at = NOW()
         WHERE id = (
           SELECT id FROM agent_prompts
           WHERE tenant_id = $1 AND enabled = TRUE
           ORDER BY cardinality(site_ids) ASC, created_at ASC
           LIMIT 1
         )`,
        [DEFAULT_TENANT_ID],
      );
    }

    await this.audit.log({
      actor: req.actor,
      action: 'prompts.delete',
      resourceType: 'agent_prompt',
      resourceId: id,
      summary: `删除提示词模板「${res.rows[0].name}」`,
    });
    return { deleted: true, id };
  }

  @RequireScopes('read')
  @Post('preview-and-test')
  async previewAndTest(@Body() body: unknown) {
    const parsed = previewAndTestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    // Resolve target site (or first available site for context)
    let site: Record<string, unknown> | null = null;
    if (d.siteId) {
      const sRes = await this.db.pool.query(
        `SELECT * FROM sites WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [d.siteId, DEFAULT_TENANT_ID],
      );
      site = sRes.rows[0] || null;
    }
    if (!site) {
      const sRes = await this.db.pool.query(
        `SELECT * FROM sites WHERE tenant_id = $1 ORDER BY is_demo ASC, created_at ASC LIMIT 1`,
        [DEFAULT_TENANT_ID],
      );
      site = sRes.rows[0] || null;
    }

    const siteId = site ? String(site.id) : '00000000-0000-0000-0000-000000000000';
    const siteName = site ? String(site.name) : '示例官网';
    const chatMode = d.chatMode || normalizeChatMode(site?.chat_mode);
    const marketingConfig = normalizeMarketingConfig(site?.marketing_config_json, siteName, chatMode);

    // Resolve prompt profile (draft overrides saved promptId)
    let promptProfile: AgentPromptProfile | null = null;
    if (d.promptId) {
      const pRes = await this.db.pool.query(
        `SELECT * FROM agent_prompts WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [d.promptId, DEFAULT_TENANT_ID],
      );
      if (pRes.rows[0]) {
        promptProfile = this.promptsService.toProfile(pRes.rows[0]);
      }
    } else if (site) {
      const eff = await this.promptsService.resolveEffectivePromptForSite(
        siteId,
        site.prompt_id ? String(site.prompt_id) : null,
      );
      promptProfile = eff.profile;
    }

    if (d.draft) {
      const baseCat = normalizePromptCategory(d.draft.category ?? promptProfile?.category ?? chatMode);
      const mergedVars = normalizePromptVariables(
        { ...(promptProfile?.variables || {}), ...(d.draft.variables || {}) },
        baseCat,
      );
      promptProfile = {
        id: promptProfile?.id || 'draft-preview',
        name: d.draft.name?.trim() || promptProfile?.name || '草稿试跑模板',
        slug: promptProfile?.slug || 'draft-preview',
        category: baseCat,
        description: promptProfile?.description || '',
        version: promptProfile?.version || 1,
        rolePrompt: d.draft.rolePrompt ?? promptProfile?.rolePrompt ?? '',
        knowledgePrompt: d.draft.knowledgePrompt ?? promptProfile?.knowledgePrompt ?? '',
        leadGuidePrompt: d.draft.leadGuidePrompt ?? promptProfile?.leadGuidePrompt ?? '',
        guardrailPrompt: d.draft.guardrailPrompt ?? promptProfile?.guardrailPrompt ?? '',
        outputStylePrompt: d.draft.outputStylePrompt ?? promptProfile?.outputStylePrompt ?? '',
        variables: mergedVars,
      };
    }

    const [tenantRes, procRes, readiness] = await Promise.all([
      this.db.pool.query(`SELECT model_policy_json FROM tenants WHERE id = $1`, [DEFAULT_TENANT_ID]),
      site
        ? this.db.pool.query(
            `SELECT name, trigger_desc, steps_md, require_auth, guardrails_json
             FROM procedures
             WHERE tenant_id = $1 AND enabled = TRUE
               AND ($2::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)
             ORDER BY created_at ASC`,
            [DEFAULT_TENANT_ID, siteId],
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      this.promptsService.resolveRuntimeReadiness(site ? siteId : null),
    ]);

    const pol = (tenantRes.rows[0]?.model_policy_json || {}) as Record<string, unknown>;
    const policy = {
      routerModel: String(pol.routerModel || 'fast-router'),
      reasonerModel: String(pol.reasonerModel || 'reasoner'),
      confidenceThreshold: Number(pol.confidenceThreshold ?? 72),
      refundCapCny: Number(pol.refundCapCny ?? 500),
      supervisorEnabled: pol.supervisorEnabled !== false,
    };

    const procedures = procRes.rows.map((pr) => {
      const g = (pr.guardrails_json || {}) as Record<string, unknown>;
      return {
        name: String(pr.name),
        triggerDesc: String(pr.trigger_desc),
        stepsMd: String(pr.steps_md),
        requireAuth: Boolean(pr.require_auth),
        guardrailSummary: String(g.summary || ''),
        toolNames: Array.isArray(g.toolNames) ? (g.toolNames as string[]) : [],
      };
    });

    const result = await this.ai.testPrompt({
      tenantId: DEFAULT_TENANT_ID,
      siteId,
      siteName,
      conversationId: 'prompt-playground',
      message: d.message,
      hmacVerified: false,
      currentUrl: d.currentUrl || (site ? `https://${(site.allowed_domains as string[])?.[0] || 'example.com'}/pricing` : 'https://example.com/pricing'),
      history: d.history,
      procedures,
      policy,
      chatMode,
      marketingConfig: marketingConfig as unknown as Record<string, unknown>,
      promptProfile: promptProfile as unknown as Record<string, unknown> | undefined,
      leadCaptured: d.leadCaptured,
      turnCount: d.turnCount,
      dryRunOnly: d.dryRunOnly,
    });

    return {
      ...result,
      siteId: site ? siteId : null,
      siteName,
      chatMode,
      readiness,
    };
  }
}
