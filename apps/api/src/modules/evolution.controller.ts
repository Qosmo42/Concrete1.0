import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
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
import { buildDirectConvConvertedSql } from '../lib/unconverted-analytics.js';
import { buildWatchtowerQueuePredicates, EvolutionService } from './evolution.service.js';
import { FaqService } from './faq.service.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sweepSchema = z.object({
  siteId: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(30).default(12),
  autoPropose: z.boolean().default(true),
  includeActiveConverted: z.boolean().default(true),
});

const extractConvSchema = z.object({
  force: z.boolean().default(true),
  generateProposalImmediate: z.boolean().default(false),
});

const generateProposalsSchema = z.object({
  siteId: z.string().uuid(),
  focusConversationId: z.string().uuid().optional(),
  maxProposals: z.number().int().min(1).max(3).default(2),
});

const abTestSchema = z.object({
  message: z.string().max(2000).optional(),
  editedValue: z.string().max(8000).optional(),
});

const applyProposalSchema = z.object({
  editedValue: z.string().max(8000).optional(),
  forkSiteExclusive: z.boolean().default(false),
  changeNote: z.string().max(200).optional(),
});

const rejectProposalSchema = z.object({
  reason: z.string().max(240).default('管理员评估暂不采纳'),
});

@ApiTags('evolution')
@Controller('v1/evolution')
export class EvolutionController {
  constructor(
    private readonly db: DatabaseService,
    private readonly evolution: EvolutionService,
    private readonly faqService: FaqService,
    private readonly audit: AuditService,
  ) {}

  @RequireScopes('read')
  @Get('summary')
  async getSummary(@Query('siteId') rawSiteId?: string) {
    const siteId = rawSiteId && rawSiteId !== 'all' && UUID_RE.test(rawSiteId) ? rawSiteId : null;
    const faqSettings = await this.faqService.getSettings();
    const autoFaqEnabled = Boolean(faqSettings.moduleEnabled && faqSettings.autoTriggerOnResolve);
    const { directConvertedSql, pendingConvertedPred, pendingSettledPred } =
      buildWatchtowerQueuePredicates({
        cAlias: 'c',
        sAlias: 's',
        includeActiveConverted: true,
        autoFaqEnabled,
      });

    const params = siteId ? [DEFAULT_TENANT_ID, siteId] : [DEFAULT_TENANT_ID];
    const iSiteCond = siteId ? ` AND i.site_id = $2` : '';
    const nullableSiteCond = siteId ? ` AND (site_id = $2 OR site_id IS NULL)` : '';
    const cSiteCond = siteId ? ` AND c.site_id = $2` : '';
    const validInsightCond = `(${directConvertedSql}) AND (i.lead_id IS NULL OR (l.id IS NOT NULL AND l.status != 'invalid'))`;

    const [propRes, insightRes, pendingConvRes] = await Promise.all([
      this.db.pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_cnt,
           COUNT(*) FILTER (WHERE status = 'applied')::int AS applied_cnt,
           COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected_cnt,
           COUNT(*) FILTER (WHERE status = 'rolled_back')::int AS rolled_back_cnt
         FROM prompt_optimization_proposals
         WHERE tenant_id = $1${nullableSiteCond}`,
        params,
      ),
      this.db.pool.query(
        `SELECT
           COUNT(*)::int AS total_cnt,
           COUNT(*) FILTER (WHERE i.attribution_type = 'human_closer_win')::int AS human_win_cnt,
           COUNT(*) FILTER (WHERE i.attribution_type = 'agent_persuaded')::int AS agent_persuaded_cnt,
           COUNT(*) FILTER (WHERE i.attribution_type = 'spontaneous_high_intent')::int AS spontaneous_cnt,
           COUNT(*) FILTER (WHERE i.used_in_proposal = FALSE AND i.attribution_type IN ('human_closer_win', 'agent_persuaded'))::int AS unused_teaching_cnt
         FROM lead_conversation_insights i
         JOIN conversations c ON c.id = i.conversation_id
         LEFT JOIN leads l ON l.id = i.lead_id
         WHERE i.tenant_id = $1${iSiteCond} AND ${validInsightCond}`,
        params,
      ),
      this.db.pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE ${pendingConvertedPred})::int AS pending_converted_convs,
           COUNT(*) FILTER (WHERE ${pendingSettledPred})::int AS pending_settled_convs
         FROM conversations c
         JOIN sites s ON s.id = c.site_id
         WHERE c.tenant_id = $1${cSiteCond}`,
        params,
      ),
    ]);

    const p = propRes.rows[0] || {};
    const i = insightRes.rows[0] || {};
    const pc = pendingConvRes.rows[0] || {};

    return {
      proposals: {
        pending: Number(p.pending_cnt ?? 0),
        applied: Number(p.applied_cnt ?? 0),
        rejected: Number(p.rejected_cnt ?? 0),
        rolledBack: Number(p.rolled_back_cnt ?? 0),
      },
      insights: {
        total: Number(i.total_cnt ?? 0),
        humanCloserWin: Number(i.human_win_cnt ?? 0),
        agentPersuaded: Number(i.agent_persuaded_cnt ?? 0),
        spontaneousHighIntent: Number(i.spontaneous_cnt ?? 0),
        unusedTeachingCount: Number(i.unused_teaching_cnt ?? 0),
      },
      queue: {
        pendingConvertedConversations: Number(pc.pending_converted_convs ?? 0),
        pendingSettledConversations: Number(pc.pending_settled_convs ?? 0),
      },
    };
  }

  @RequireScopes('ops:write')
  @Post('sweep')
  async triggerSweep(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = sweepSchema.safeParse(body || {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;
    const out = await this.evolution.runWatchtowerSweep({
      siteId: d.siteId || null,
      limit: d.limit,
      autoPropose: d.autoPropose,
      includeActiveConverted: d.includeActiveConverted,
    });
    await this.audit.log({
      actor: req.actor,
      action: 'evolution.sweep',
      resourceType: 'evolution_sweep',
      resourceId: d.siteId || 'all',
      summary: `手动触发会话进化巡检（处理 ${out.processedConversations} 通会话，沉淀 FAQ ${out.faqCreatedOrUpdated} 条，提炼留资洞察 ${out.insightsExtracted} 条，生成话术建议 ${out.proposalsGenerated} 条）`,
    });
    return out;
  }

  @RequireScopes('ops:write')
  @Post('conversations/:conversationId/extract')
  async extractConversation(
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!UUID_RE.test(conversationId)) throw new BadRequestException('Invalid conversationId');
    const parsed = extractConvSchema.safeParse(body || {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const out = await this.evolution.processConversationEvolution(conversationId, {
      triggerType: 'manual_conversation',
      force: parsed.data.force,
      generateProposalImmediate: parsed.data.generateProposalImmediate,
      actor: req.actor,
    });
    await this.audit.log({
      actor: req.actor,
      action: 'evolution.conversation.extract',
      resourceType: 'conversation',
      resourceId: conversationId,
      summary: `对会话 ${conversationId.slice(0, 8)} 执行双轨提炼（FAQ 变更 ${out.faqMutatedCount} 条${out.insight ? `，归因：${out.insight.attributionLabel}` : ''}）`,
    });
    return out;
  }

  @RequireScopes('read')
  @Get('insights')
  async listInsights(
    @Query('siteId') rawSiteId?: string,
    @Query('attributionType') attributionType?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const siteId = rawSiteId && rawSiteId !== 'all' && UUID_RE.test(rawSiteId) ? rawSiteId : null;
    return this.evolution.listInsights({
      siteId,
      attributionType,
      limit: limitRaw ? Number(limitRaw) : 40,
    });
  }

  @RequireScopes('read')
  @Get('proposals')
  async listProposals(
    @Query('siteId') rawSiteId?: string,
    @Query('status') status = 'all',
    @Query('limit') limitRaw?: string,
  ) {
    const siteId = rawSiteId && rawSiteId !== 'all' && UUID_RE.test(rawSiteId) ? rawSiteId : null;
    return this.evolution.listProposals({
      siteId,
      status,
      limit: limitRaw ? Number(limitRaw) : 40,
    });
  }

  @RequireScopes('ops:write')
  @Post('proposals/generate')
  async generateProposals(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = generateProposalsSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.evolution.generateProposalsForSite(parsed.data.siteId, {
      focusConversationId: parsed.data.focusConversationId,
      maxProposals: parsed.data.maxProposals,
      actor: req.actor,
    });
  }

  @RequireScopes('ops:write')
  @Post('proposals/:id/ab-test')
  async runAbTest(@Param('id') id: string, @Body() body: unknown) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid proposal id');
    const parsed = abTestSchema.safeParse(body || {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.evolution.previewProposalAbTest(id, parsed.data);
  }

  @RequireScopes('ops:write')
  @Post('proposals/:id/apply')
  async applyProposal(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid proposal id');
    const parsed = applyProposalSchema.safeParse(body || {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.evolution.applyProposal(id, parsed.data, req.actor);
  }

  @RequireScopes('ops:write')
  @Post('proposals/:id/reject')
  async rejectProposal(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid proposal id');
    const parsed = rejectProposalSchema.safeParse(body || {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.evolution.rejectProposal(id, parsed.data.reason, req.actor);
  }

  @RequireScopes('ops:write')
  @Post('proposals/:id/rollback')
  async rollbackProposal(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid proposal id');
    return this.evolution.rollbackProposal(id, req.actor);
  }
}
