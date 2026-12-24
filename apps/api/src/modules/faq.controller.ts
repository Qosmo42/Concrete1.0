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
import { AiClientService } from '../infra/ai-client.service.js';
import { AuditService } from '../common/audit.service.js';
import { JobsService } from '../common/jobs.service.js';
import { RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';

const generateFromSourceSchema = z.object({
  sourceId: z.string().uuid(),
  count: z.number().int().min(1).max(20).default(6),
});

const mineConversationsSchema = z.object({
  days: z.number().int().min(1).max(90).default(14),
  siteId: z.string().uuid().optional(),
  maxItems: z.number().int().min(1).max(15).default(8),
  conversationIds: z.array(z.string().uuid()).optional(),
});

const updateCandidateSchema = z.object({
  question: z.string().min(2).max(500).optional(),
  similarQuestions: z.array(z.string().min(1)).optional(),
  answer: z.string().min(2).max(4000).optional(),
  audience: z.enum(['public', 'authenticated', 'vip']).optional(),
  siteIds: z.array(z.string().uuid()).optional(),
});

function toVectorLiteral(vec: number[]): string {
  return `[${vec.map((x) => Number(x).toFixed(6)).join(',')}]`;
}

function mapCandidate(r: Record<string, unknown>) {
  return {
    id: r.id,
    siteIds: Array.isArray(r.site_ids) ? r.site_ids : [],
    audience: r.audience,
    question: r.question,
    similarQuestions: Array.isArray(r.similar_questions_json) ? r.similar_questions_json : [],
    answer: r.answer,
    originType: r.origin_type,
    originRefs: Array.isArray(r.origin_refs_json) ? r.origin_refs_json : [],
    duplicateChunkId: r.duplicate_chunk_id || null,
    duplicateScore: r.duplicate_score !== null ? Number(r.duplicate_score) : null,
    status: r.status,
    publishedSourceId: r.published_source_id || null,
    reviewedBy: r.reviewed_by || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

@ApiTags('faq')
@Controller('v1/faq')
export class FaqController {
  constructor(
    private readonly db: DatabaseService,
    private readonly ai: AiClientService,
    private readonly jobs: JobsService,
    private readonly audit: AuditService,
  ) {}

  @RequireScopes('read')
  @Get('candidates')
  async listCandidates(
    @Query('status') status = 'all',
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

    const params: unknown[] = [DEFAULT_TENANT_ID];
    const where = ['tenant_id = $1'];
    if (status && status !== 'all') {
      params.push(status);
      where.push(`status = $${params.length}`);
    }
    if (siteId === 'global' || (siteId && scopeMode === 'global')) {
      where.push(`cardinality(site_ids) = 0`);
    } else if (siteId && scopeMode === 'exclusive') {
      params.push(siteId);
      where.push(`$${params.length}::uuid = ANY(site_ids)`);
    } else if (siteId) {
      params.push(siteId);
      where.push(`($${params.length}::uuid = ANY(site_ids) OR cardinality(site_ids) = 0)`);
    }

    const [res, siteRes] = await Promise.all([
      this.db.pool.query(
        `SELECT * FROM faq_candidates WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 100`,
        params,
      ),
      this.db.pool.query(`SELECT id, name, theme_json FROM sites WHERE tenant_id = $1`, [
        DEFAULT_TENANT_ID,
      ]),
    ]);

    const siteMap = new Map(
      siteRes.rows.map((s) => {
        const theme = (s.theme_json || {}) as Record<string, unknown>;
        return [String(s.id), String(theme.shortName || s.name)];
      }),
    );

    return {
      items: res.rows.map((r) => {
        const mapped = mapCandidate(r);
        const ids = mapped.siteIds as string[];
        return {
          ...mapped,
          isGlobal: ids.length === 0,
          siteNames: ids.length > 0 ? ids.map((id) => siteMap.get(id) || id) : ['全局通用'],
        };
      }),
    };
  }

  @RequireScopes('ops:write')
  @Post('generate-from-source')
  async generateFromSource(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = generateFromSourceSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const { sourceId, count } = parsed.data;

    const srcRes = await this.db.pool.query(
      `SELECT id, title, site_ids, audience FROM knowledge_sources WHERE id = $1 AND tenant_id = $2`,
      [sourceId, DEFAULT_TENANT_ID],
    );
    const src = srcRes.rows[0];
    if (!src) throw new NotFoundException('Knowledge source not found');

    const job = await this.jobs.createAndRun(
      'faq_generate',
      { sourceId, sourceTitle: src.title, count },
      req.actor?.actorLabel || 'system',
      async ({ setProgress }) => {
        const chunkRes = await this.db.pool.query(
          `SELECT content FROM knowledge_chunks WHERE source_id = $1 ORDER BY created_at ASC LIMIT 16`,
          [sourceId],
        );
        const chunks = chunkRes.rows.map((c) => String(c.content));
        await setProgress(1, 3);

        const generated = await this.ai.generateFaqFromSource({
          tenantId: DEFAULT_TENANT_ID,
          sourceId,
          sourceTitle: String(src.title),
          chunks,
          count,
        });
        await setProgress(2, 3);

        const createdIds: string[] = [];
        for (const item of generated.items) {
          const ins = await this.db.pool.query(
            `INSERT INTO faq_candidates (
               tenant_id, site_ids, audience, question, similar_questions_json, answer,
               origin_type, origin_refs_json, duplicate_chunk_id, duplicate_score, status
             ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, 'source', $7::jsonb, $8, $9, 'draft')
             RETURNING id`,
            [
              DEFAULT_TENANT_ID,
              Array.isArray(src.site_ids) ? src.site_ids : [],
              src.audience,
              item.question,
              JSON.stringify(item.similarQuestions),
              item.answer,
              JSON.stringify([{ sourceId, sourceTitle: src.title }]),
              item.duplicateChunkId,
              item.duplicateScore,
            ],
          );
          createdIds.push(String(ins.rows[0].id));
        }
        await setProgress(3, 3);
        return { mode: generated.mode, createdCount: createdIds.length, candidateIds: createdIds };
      },
    );

    await this.audit.log({
      actor: req.actor,
      action: 'faq.generate_from_source',
      resourceType: 'async_job',
      resourceId: job.id,
      summary: `从知识源「${src.title}」触发 AI 生成 FAQ 任务（目标 ${count} 条）`,
    });

    return { job };
  }

  @RequireScopes('ops:write')
  @Post('mine-from-conversations')
  async mineFromConversations(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = mineConversationsSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const { days, siteId, maxItems, conversationIds } = parsed.data;

    const job = await this.jobs.createAndRun(
      'faq_mine',
      { days, siteId: siteId || 'all', maxItems },
      req.actor?.actorLabel || 'system',
      async ({ setProgress }) => {
        const params: unknown[] = [DEFAULT_TENANT_ID];
        const where = ['c.tenant_id = $1'];
        if (conversationIds && conversationIds.length > 0) {
          params.push(conversationIds);
          where.push(`c.id = ANY($${params.length}::uuid[])`);
        } else {
          params.push(days);
          where.push(`c.updated_at >= NOW() - ($${params.length} || ' days')::interval`);
          if (siteId) {
            params.push(siteId);
            where.push(`c.site_id = $${params.length}`);
          }
        }

        const convs = await this.db.pool.query(
          `SELECT c.id, c.site_id,
                  (SELECT q.knowledge_gap_topic FROM qa_evaluations q WHERE q.conversation_id = c.id ORDER BY q.created_at DESC LIMIT 1) AS gap_topic
           FROM conversations c
           WHERE ${where.join(' AND ')}
           ORDER BY c.updated_at DESC
           LIMIT 15`,
          params,
        );

        await setProgress(1, 3);
        const transcripts: Array<{
          conversationId: string;
          knowledgeGapTopic: string | null;
          messages: Array<{ senderType: string; content: string; internalNote: boolean }>;
        }> = [];

        for (const c of convs.rows) {
          const msgs = await this.db.pool.query(
            `SELECT sender_type, content, internal_note FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT 16`,
            [c.id],
          );
          transcripts.push({
            conversationId: String(c.id),
            knowledgeGapTopic: c.gap_topic || null,
            messages: msgs.rows.map((m) => ({
              senderType: String(m.sender_type),
              content: String(m.content),
              internalNote: Boolean(m.internal_note),
            })),
          });
        }

        const mined = await this.ai.mineFaqFromConversations({
          tenantId: DEFAULT_TENANT_ID,
          transcripts,
          maxItems,
        });
        await setProgress(2, 3);

        // Derive site ownership from explicit siteId or from the mined conversations' unique sites
        const convSiteIds = Array.from(
          new Set(convs.rows.map((c) => String(c.site_id)).filter(Boolean)),
        );
        const defaultSiteIds = siteId ? [siteId] : convSiteIds.length === 1 ? convSiteIds : [];
        const createdIds: string[] = [];
        for (const item of mined.items) {
          const ins = await this.db.pool.query(
            `INSERT INTO faq_candidates (
               tenant_id, site_ids, audience, question, similar_questions_json, answer,
               origin_type, origin_refs_json, duplicate_chunk_id, duplicate_score, status
             ) VALUES ($1, $2, 'public', $3, $4::jsonb, $5, $6, $7::jsonb, $8, $9, 'draft')
             RETURNING id`,
            [
              DEFAULT_TENANT_ID,
              defaultSiteIds,
              item.question,
              JSON.stringify(item.similarQuestions),
              item.answer,
              conversationIds?.length ? 'gap' : 'conversation_mining',
              JSON.stringify(transcripts.map((t) => t.conversationId)),
              item.duplicateChunkId,
              item.duplicateScore,
            ],
          );
          createdIds.push(String(ins.rows[0].id));
        }

        await setProgress(3, 3);
        return { mode: mined.mode, createdCount: createdIds.length, candidateIds: createdIds };
      },
    );

    await this.audit.log({
      actor: req.actor,
      action: 'faq.mine_from_conversations',
      resourceType: 'async_job',
      resourceId: job.id,
      summary: `触发历史会话/知识缺口挖掘 FAQ 任务（目标 ${maxItems} 条）`,
    });

    return { job };
  }

  @RequireScopes('ops:write')
  @Patch('candidates/:id')
  async updateCandidate(@Param('id') id: string, @Body() body: unknown) {
    const parsed = updateCandidateSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const cur = await this.db.pool.query(
      `SELECT * FROM faq_candidates WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!cur.rows[0]) throw new NotFoundException('FAQ candidate not found');
    const row = cur.rows[0];

    const res = await this.db.pool.query(
      `UPDATE faq_candidates
       SET question = $1, similar_questions_json = $2::jsonb, answer = $3,
           audience = $4, site_ids = $5, updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [
        d.question ?? row.question,
        JSON.stringify(d.similarQuestions ?? row.similar_questions_json ?? []),
        d.answer ?? row.answer,
        d.audience ?? row.audience,
        d.siteIds ?? row.site_ids,
        id,
      ],
    );
    return { item: mapCandidate(res.rows[0]) };
  }

  @RequireScopes('ops:write')
  @Post('candidates/:id/approve')
  async approveCandidate(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const res = await this.db.pool.query(
      `UPDATE faq_candidates
       SET status = 'approved', reviewed_by = $1, updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3
       RETURNING *`,
      [req.actor?.actorLabel || 'admin', id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('FAQ candidate not found');
    return { item: mapCandidate(res.rows[0]) };
  }

  @RequireScopes('ops:write')
  @Post('candidates/:id/reject')
  async rejectCandidate(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const res = await this.db.pool.query(
      `UPDATE faq_candidates
       SET status = 'rejected', reviewed_by = $1, updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3
       RETURNING *`,
      [req.actor?.actorLabel || 'admin', id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('FAQ candidate not found');
    return { item: mapCandidate(res.rows[0]) };
  }

  private async publishOne(id: string, actorLabel: string) {
    const cur = await this.db.pool.query(
      `SELECT * FROM faq_candidates WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!cur.rows[0]) throw new NotFoundException('FAQ candidate not found');
    const c = cur.rows[0];
    if (c.status === 'published' && c.published_source_id) {
      return { candidate: mapCandidate(c), sourceId: String(c.published_source_id), alreadyPublished: true };
    }

    const similar = Array.isArray(c.similar_questions_json) ? (c.similar_questions_json as string[]) : [];
    const faqText = [
      `标准问题：${c.question}`,
      similar.length ? `常见问法：${similar.join(' / ')}` : '',
      `标准答复：${c.answer}`,
    ]
      .filter(Boolean)
      .join('\n');

    // Keep empty array [] as dynamic global (do NOT expand to current sites)
    const siteIds = Array.isArray(c.site_ids) ? (c.site_ids as string[]) : [];

    const title = `FAQ · ${String(c.question).slice(0, 64)}`;
    const srcRes = await this.db.pool.query(
      `INSERT INTO knowledge_sources (
         tenant_id, type, title, source_url, raw_content, chunk_mode, site_ids, audience, sync_status, chunk_count, last_indexed_at
       ) VALUES ($1, 'faq', $2, $3, $4, 'none', $5, $6, 'synced', 1, NOW())
       RETURNING id`,
      [DEFAULT_TENANT_ID, title, `faq://candidate/${id}`, faqText, siteIds, c.audience],
    );
    const sourceId = String(srcRes.rows[0].id);

    const emb = await this.ai.embedTexts(DEFAULT_TENANT_ID, [faqText]);
    if (emb?.configured && emb.vectors[0]?.length === 1536) {
      await this.db.pool.query(
        `INSERT INTO knowledge_chunks (
           tenant_id, source_id, site_ids, audience, content, embedding, embedding_model, embedding_dim, metadata_json
         ) VALUES ($1, $2, $3, $4, $5, $6::vector, $7, $8, $9::jsonb)`,
        [
          DEFAULT_TENANT_ID,
          sourceId,
          siteIds,
          c.audience,
          faqText,
          toVectorLiteral(emb.vectors[0]),
          emb.model,
          emb.origDim,
          JSON.stringify({ faqCandidateId: id, question: c.question }),
        ],
      );
      await this.db.pool.query(
        `UPDATE knowledge_sources SET embedding_model = $1 WHERE id = $2`,
        [emb.model, sourceId],
      );
    } else {
      await this.db.pool.query(
        `INSERT INTO knowledge_chunks (tenant_id, source_id, site_ids, audience, content, metadata_json)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          DEFAULT_TENANT_ID,
          sourceId,
          siteIds,
          c.audience,
          faqText,
          JSON.stringify({ faqCandidateId: id, question: c.question }),
        ],
      );
    }

    const updated = await this.db.pool.query(
      `UPDATE faq_candidates
       SET status = 'published', published_source_id = $1, reviewed_by = $2, updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [sourceId, actorLabel, id],
    );

    return { candidate: mapCandidate(updated.rows[0]), sourceId, alreadyPublished: false };
  }

  @RequireScopes('ops:write')
  @Post('candidates/:id/publish')
  async publishCandidate(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const out = await this.publishOne(id, req.actor?.actorLabel || 'admin');
    await this.audit.log({
      actor: req.actor,
      action: 'faq.publish',
      resourceType: 'faq_candidate',
      resourceId: id,
      summary: `发布 FAQ「${String(out.candidate.question).slice(0, 48)}」进入知识库`,
      meta: { sourceId: out.sourceId },
    });
    return out;
  }

  @RequireScopes('ops:write')
  @Post('candidates/batch-publish')
  async batchPublish(@Body() body: { ids: string[] }, @Req() req: AuthenticatedRequest) {
    if (!Array.isArray(body?.ids) || body.ids.length === 0) {
      throw new BadRequestException('请至少选择一条 FAQ 草稿');
    }
    const published: string[] = [];
    for (const id of body.ids) {
      const out = await this.publishOne(id, req.actor?.actorLabel || 'admin');
      published.push(out.sourceId);
    }
    await this.audit.log({
      actor: req.actor,
      action: 'faq.batch_publish',
      resourceType: 'faq_candidate',
      summary: `批量发布 ${published.length} 条 FAQ 至知识库`,
    });
    return { publishedCount: published.length, sourceIds: published };
  }

  @RequireScopes('ops:write')
  @Delete('candidates/:id')
  async deleteCandidate(@Param('id') id: string) {
    const res = await this.db.pool.query(
      `DELETE FROM faq_candidates WHERE id = $1 AND tenant_id = $2 RETURNING id`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('FAQ candidate not found');
    return { deleted: true, id };
  }
}
