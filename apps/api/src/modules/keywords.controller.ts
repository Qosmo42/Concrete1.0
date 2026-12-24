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
import { AuditService } from '../common/audit.service.js';
import { RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';

const createKeywordSchema = z.object({
  siteId: z.string().uuid().nullable().optional(),
  keyword: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(60).default('产品能力'),
  synonyms: z.array(z.string().trim().min(1).max(80)).default([]),
  priority: z.enum(['high', 'medium', 'low']).default('medium'),
  intentHint: z.string().max(1000).default(''),
  enabled: z.boolean().default(true),
});

const updateKeywordSchema = z.object({
  siteId: z.string().uuid().nullable().optional(),
  keyword: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  synonyms: z.array(z.string().trim().min(1).max(80)).optional(),
  priority: z.enum(['high', 'medium', 'low']).optional(),
  intentHint: z.string().max(1000).optional(),
  enabled: z.boolean().optional(),
});

const batchImportSchema = z.object({
  siteId: z.string().uuid().nullable().optional(),
  category: z.string().trim().min(1).max(60).default('产品能力'),
  priority: z.enum(['high', 'medium', 'low']).default('medium'),
  rawLines: z.string().min(1).max(20000),
});

@ApiTags('keywords')
@Controller('v1/keywords')
export class KeywordsController {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  @RequireScopes('read')
  @Get()
  async listKeywords(
    @Query('siteId') siteId?: string,
    @Query('scopeMode') scopeMode = 'effective',
    @Query('category') category?: string,
    @Query('priority') priority?: string,
    @Query('coverage') coverage?: string,
    @Query('q') q?: string,
  ) {
    const [kwRes, siteRes, faqRes] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM business_keywords
         WHERE tenant_id = $1
         ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, hit_count DESC, updated_at DESC`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(`SELECT id, name, theme_json FROM sites WHERE tenant_id = $1`, [
        DEFAULT_TENANT_ID,
      ]),
      this.db.pool.query(
        `SELECT id, slug, question, status, keywords, keyword_ids
         FROM faq_documents
         WHERE tenant_id = $1 AND status != 'archived'`,
        [DEFAULT_TENANT_ID],
      ),
    ]);

    const siteMap = new Map<string, { name: string; shortName: string }>(
      siteRes.rows.map((s) => {
        const theme = (s.theme_json || {}) as Record<string, unknown>;
        return [s.id as string, { name: String(s.name), shortName: String(theme.shortName || s.name) }];
      }),
    );

    const allItems = kwRes.rows.map((r) => {
      const kwLower = String(r.keyword || '').toLowerCase();
      const matchedFaqs = faqRes.rows.filter((f) => {
        const ids = Array.isArray(f.keyword_ids) ? (f.keyword_ids as string[]) : [];
        const kws = Array.isArray(f.keywords) ? (f.keywords as string[]) : [];
        return ids.includes(r.id) || kws.some((k) => k.toLowerCase() === kwLower);
      });
      const siteInfo = r.site_id ? siteMap.get(r.site_id) : null;
      return {
        id: r.id as string,
        siteId: (r.site_id as string | null) ?? null,
        siteName: siteInfo ? siteInfo.shortName : '全部站点通用',
        siteFullName: siteInfo ? siteInfo.name : '全部站点通用',
        keyword: String(r.keyword),
        category: String(r.category),
        synonyms: Array.isArray(r.synonyms) ? (r.synonyms as string[]) : [],
        priority: String(r.priority) as 'high' | 'medium' | 'low',
        intentHint: String(r.intent_hint || ''),
        hitCount: Number(r.hit_count ?? 0),
        enabled: Boolean(r.enabled),
        coveredFaqCount: matchedFaqs.length,
        publishedFaqCount: matchedFaqs.filter((f) => f.status === 'published').length,
        linkedFaqs: matchedFaqs.map((f) => ({
          id: f.id as string,
          slug: String(f.slug),
          question: String(f.question),
          status: String(f.status),
        })),
        updatedAt: r.updated_at,
      };
    });

    // Apply site scope first so summary KPIs reflect the active site view accurately
    const siteScoped = allItems.filter((item) => {
      if (!siteId || siteId === 'all') return true;
      if (siteId === 'global' || scopeMode === 'global') return item.siteId === null;
      if (scopeMode === 'exclusive') return item.siteId === siteId;
      return item.siteId === siteId || item.siteId === null;
    });

    const total = siteScoped.length;
    const highPriority = siteScoped.filter((i) => i.priority === 'high').length;
    const covered = siteScoped.filter((i) => i.coveredFaqCount > 0).length;
    const uncovered = total - covered;
    const coverageRate = total > 0 ? Number(((covered / total) * 100).toFixed(1)) : 0;

    // Apply secondary UI filters
    const filtered = siteScoped.filter((item) => {
      if (category && category !== 'all' && item.category !== category) return false;
      if (priority && priority !== 'all' && item.priority !== priority) return false;
      if (coverage === 'covered' && item.coveredFaqCount === 0) return false;
      if (coverage === 'gap' && item.coveredFaqCount > 0) return false;
      if (q && q.trim()) {
        const needle = q.trim().toLowerCase();
        const hay = `${item.keyword} ${item.synonyms.join(' ')} ${item.intentHint} ${item.category}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    const categories = Array.from(new Set(siteScoped.map((i) => i.category)));

    return {
      summary: {
        total,
        highPriority,
        covered,
        uncovered,
        coverageRate,
      },
      categories,
      items: filtered,
    };
  }

  @RequireScopes('ops:write')
  @Post()
  async createKeyword(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = createKeywordSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const cleanSynonyms = Array.from(new Set(d.synonyms.map((s) => s.trim()).filter(Boolean)));

    try {
      const res = await this.db.pool.query(
        `INSERT INTO business_keywords (tenant_id, site_id, keyword, category, synonyms, priority, intent_hint, enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          DEFAULT_TENANT_ID,
          d.siteId ?? null,
          d.keyword,
          d.category,
          cleanSynonyms,
          d.priority,
          d.intentHint,
          d.enabled,
        ],
      );
      await this.audit.log({
        actor: req.actor,
        action: 'keywords.create',
        resourceType: 'business_keyword',
        resourceId: String(res.rows[0].id),
        summary: `新增业务关键词「${d.keyword}」`,
      });
      return { item: res.rows[0] };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('uq_business_keywords')) {
        throw new BadRequestException(`关键词「${d.keyword}」在当前站点范围下已存在`);
      }
      throw err;
    }
  }

  @RequireScopes('ops:write')
  @Post('batch')
  async batchImport(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = batchImportSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    // Support formats per line:
    // "关键词" OR "关键词 | 同义词1,同义词2 | 回答口径提示"
    const lines = d.rawLines
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    let created = 0;
    let skipped = 0;
    for (const line of lines) {
      const parts = line.split(/[|｜]/).map((p) => p.trim());
      const keyword = parts[0]?.slice(0, 120);
      if (!keyword) continue;
      const synonyms = parts[1]
        ? parts[1]
            .split(/[,，、;；]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      const intentHint = parts[2] || '';

      const res = await this.db.pool.query(
        `INSERT INTO business_keywords (tenant_id, site_id, keyword, category, synonyms, priority, intent_hint, enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [DEFAULT_TENANT_ID, d.siteId ?? null, keyword, d.category, synonyms, d.priority, intentHint],
      );
      if (res.rows[0]) {
        created += 1;
      } else {
        skipped += 1;
      }
    }

    await this.audit.log({
      actor: req.actor,
      action: 'keywords.batch_import',
      resourceType: 'business_keyword',
      summary: `批量导入业务关键词（新增 ${created} 个，跳过 ${skipped} 个）`,
    });
    return { created, skipped, totalParsed: lines.length };
  }

  @RequireScopes('ops:write')
  @Patch(':id')
  async updateKeyword(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const parsed = updateKeywordSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const existing = await this.db.pool.query(
      `SELECT * FROM business_keywords WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    const cur = existing.rows[0];
    if (!cur) throw new NotFoundException('Keyword not found');

    const d = parsed.data;
    const nextSiteId = d.siteId !== undefined ? d.siteId : cur.site_id;
    const nextKeyword = d.keyword ?? cur.keyword;
    const nextCategory = d.category ?? cur.category;
    const nextSynonyms = d.synonyms !== undefined ? Array.from(new Set(d.synonyms)) : cur.synonyms;
    const nextPriority = d.priority ?? cur.priority;
    const nextIntentHint = d.intentHint !== undefined ? d.intentHint : cur.intent_hint;
    const nextEnabled = d.enabled !== undefined ? d.enabled : cur.enabled;

    try {
      const updated = await this.db.pool.query(
        `UPDATE business_keywords
         SET site_id = $1, keyword = $2, category = $3, synonyms = $4, priority = $5,
             intent_hint = $6, enabled = $7, updated_at = NOW()
         WHERE id = $8 AND tenant_id = $9
         RETURNING *`,
        [
          nextSiteId,
          nextKeyword,
          nextCategory,
          nextSynonyms,
          nextPriority,
          nextIntentHint,
          nextEnabled,
          id,
          DEFAULT_TENANT_ID,
        ],
      );

      await this.audit.log({
        actor: req.actor,
        action: 'keywords.update',
        resourceType: 'business_keyword',
        resourceId: id,
        summary: `更新业务关键词「${nextKeyword}」`,
      });
      return { item: updated.rows[0] };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('uq_business_keywords')) {
        throw new BadRequestException(`关键词「${nextKeyword}」在当前站点范围下已存在`);
      }
      throw err;
    }
  }

  @RequireScopes('ops:write')
  @Delete(':id')
  async deleteKeyword(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const res = await this.db.pool.query(
      `DELETE FROM business_keywords WHERE id = $1 AND tenant_id = $2 RETURNING id, keyword`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('Keyword not found');
    await this.audit.log({
      actor: req.actor,
      action: 'keywords.delete',
      resourceType: 'business_keyword',
      resourceId: id,
      summary: `删除业务关键词「${res.rows[0].keyword}」`,
    });
    return { deleted: true, id };
  }
}
