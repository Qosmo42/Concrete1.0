import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RedisService } from '../infra/redis.service.js';
import { AuditService } from '../common/audit.service.js';
import type { RequestActor } from '../common/auth.types.js';
import { renderSafeMarkdownToHtml } from '../lib/faq-markdown.js';
import { normalizeSiteFaqConfig } from '../lib/faq-portal-config.js';
import { normalizeSiteChatPageConfig } from '../lib/chat-page-config.js';

export const DEMO_SITE_ID = '22222222-2222-4222-8222-222222222299';
export const DEMO_SITE_KEY = 'sk_demo_zhiyun_01';

const DEMO_IDS = {
  kbPricing: '77777777-7777-4777-8777-777777777791',
  kbEmbed: '77777777-7777-4777-8777-777777777792',
  kbRefund: '77777777-7777-4777-8777-777777777793',
  procSales: '88888888-8888-4888-8888-888888888891',
  procRefund: '88888888-8888-4888-8888-888888888892',
  connHealth: '99999999-9999-4999-8999-999999999991',
  visitor1: '33333333-3333-4333-8333-333333333391',
  visitor2: '33333333-3333-4333-8333-333333333392',
  visitor3: '33333333-3333-4333-8333-333333333393',
  visitor4: '33333333-3333-4333-8333-333333333394',
  visitor5: '33333333-3333-4333-8333-333333333395',
  conv1: '44444444-4444-4444-8444-444444444491',
  conv2: '44444444-4444-4444-8444-444444444492',
  conv3: '44444444-4444-4444-8444-444444444493',
  conv4: '44444444-4444-4444-8444-444444444494',
  conv5: '44444444-4444-4444-8444-444444444495',
  cand1: '55555555-5555-4555-8555-555555555591',
  cand2: '55555555-5555-4555-8555-555555555592',
};

@Injectable()
export class DemoSiteService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Transactionally deletes a single site and cleans UUID[] array references safely.
   * Exclusive array assets (`site_ids = ARRAY[siteId]`) are deleted by default so they NEVER
   * silently turn into `{}` (global). Multi-site shared assets remove only `siteId`.
   */
  async deleteSiteSafely(
    siteId: string,
    exclusiveAssets: 'delete' | 'keep_global' = 'delete',
    actor?: RequestActor,
  ): Promise<{ deleted: true; id: string; name: string; removedCounts: Record<string, number> }> {
    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');

      const siteRes = await client.query(
        `SELECT id, name, is_demo FROM sites WHERE id = $1 AND tenant_id = $2`,
        [siteId, DEFAULT_TENANT_ID],
      );
      const site = siteRes.rows[0];
      if (!site) {
        throw new NotFoundException('Site not found');
      }

      const removedCounts: Record<string, number> = {
        knowledgeSources: 0,
        faqCandidates: 0,
        procedures: 0,
        connectors: 0,
        agentPrompts: 0,
        faqJobs: 0,
      };

      const arrayTables: Array<{
        table: 'knowledge_sources' | 'faq_candidates' | 'procedures' | 'connectors' | 'agent_prompts';
        key: keyof typeof removedCounts;
      }> = [
        { table: 'knowledge_sources', key: 'knowledgeSources' },
        { table: 'faq_candidates', key: 'faqCandidates' },
        { table: 'procedures', key: 'procedures' },
        { table: 'connectors', key: 'connectors' },
        { table: 'agent_prompts', key: 'agentPrompts' },
      ];

      for (const { table, key } of arrayTables) {
        if (exclusiveAssets === 'delete') {
          const delRes = await client.query(
            `DELETE FROM ${table}
             WHERE tenant_id = $1 AND site_ids = ARRAY[$2::uuid]`,
            [DEFAULT_TENANT_ID, siteId],
          );
          removedCounts[key] = delRes.rowCount ?? 0;
        } else {
          await client.query(
            `UPDATE ${table}
             SET site_ids = '{}'::uuid[], updated_at = NOW()
             WHERE tenant_id = $1 AND site_ids = ARRAY[$2::uuid]`,
            [DEFAULT_TENANT_ID, siteId],
          );
        }

        // Remove siteId from multi-site shared rows (cardinality > 1)
        await client.query(
          `UPDATE ${table}
           SET site_ids = array_remove(site_ids, $2::uuid), updated_at = NOW()
           WHERE tenant_id = $1 AND $2::uuid = ANY(site_ids) AND cardinality(site_ids) > 1`,
          [DEFAULT_TENANT_ID, siteId],
        );
      }

      // Sync knowledge_chunks.site_ids for any remaining (shared or kept) sources
      if (exclusiveAssets === 'keep_global') {
        await client.query(
          `UPDATE knowledge_chunks
           SET site_ids = '{}'::uuid[]
           WHERE tenant_id = $1 AND site_ids = ARRAY[$2::uuid]`,
          [DEFAULT_TENANT_ID, siteId],
        );
      }
      await client.query(
        `UPDATE knowledge_chunks
         SET site_ids = array_remove(site_ids, $2::uuid)
         WHERE tenant_id = $1 AND $2::uuid = ANY(site_ids)`,
        [DEFAULT_TENANT_ID, siteId],
      );

      // Remove faq_generation_jobs bound to this site
      const jobsDel = await client.query(
        `DELETE FROM faq_generation_jobs WHERE tenant_id = $1 AND site_id = $2`,
        [DEFAULT_TENANT_ID, siteId],
      );
      removedCounts.faqJobs = jobsDel.rowCount ?? 0;

      // Remove ai_usage_logs bound to this site if demo
      if (site.is_demo) {
        await client.query(
          `DELETE FROM ai_usage_logs WHERE tenant_id = $1 AND site_id = $2`,
          [DEFAULT_TENANT_ID, siteId],
        );
      }

      // Collect bound custom FAQ & Chat domains before cascade delete so Redis domain cache can be purged
      const [faqDomainsRes, chatDomainsRes] = await Promise.all([
        client.query<{ domain: string }>(
          `SELECT domain FROM site_faq_domains WHERE site_id = $1`,
          [siteId],
        ),
        client.query<{ domain: string }>(
          `SELECT domain FROM site_chat_domains WHERE site_id = $1`,
          [siteId],
        ),
      ]);
      const boundFaqDomains = faqDomainsRes.rows.map((r) => String(r.domain));
      const boundChatDomains = chatDomainsRes.rows.map((r) => String(r.domain));

      // Finally delete site itself: ON DELETE CASCADE cleans visitors, conversations, messages,
      // qa_evaluations, business_keywords, faq_documents, faq_revisions, site_faq_domains, site_chat_domains, and site-specific ai_scene_routes.
      // Tenant default ai_scene_routes (site_id IS NULL) and ai_providers are NEVER touched.
      await client.query(`DELETE FROM sites WHERE id = $1 AND tenant_id = $2`, [
        siteId,
        DEFAULT_TENANT_ID,
      ]);

      await client.query('COMMIT');

      if (boundFaqDomains.length > 0 || boundChatDomains.length > 0) {
        await Promise.all([
          ...boundFaqDomains.map((d) =>
            this.redis.client.del(`faq:domain:${d.toLowerCase()}`).catch(() => {}),
          ),
          ...boundChatDomains.map((d) =>
            this.redis.client.del(`chat:domain:${d.toLowerCase()}`).catch(() => {}),
          ),
        ]);
      }

      await this.audit.log({
        actor,
        action: site.is_demo ? 'sites.demo.clear' : 'sites.delete',
        resourceType: 'site',
        resourceId: siteId,
        summary: `安全删除站点「${site.name}」（独占资产策略：${exclusiveAssets}）`,
        meta: { removedCounts, isDemo: Boolean(site.is_demo) },
      });

      return { deleted: true, id: siteId, name: String(site.name), removedCounts };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async clearDemoSite(actor?: RequestActor): Promise<{
    cleared: boolean;
    deletedSiteIds: string[];
    message: string;
  }> {
    const res = await this.db.pool.query(
      `SELECT id FROM sites
       WHERE tenant_id = $1
         AND (is_demo = TRUE OR id = $2 OR site_key = $3 OR COALESCE(theme_json->>'isDemo', 'false') = 'true')`,
      [DEFAULT_TENANT_ID, DEMO_SITE_ID, DEMO_SITE_KEY],
    );

    if (res.rows.length === 0) {
      return {
        cleared: false,
        deletedSiteIds: [],
        message: '当前没有需要清理的示例站点。',
      };
    }

    const deletedSiteIds: string[] = [];
    for (const row of res.rows) {
      await this.deleteSiteSafely(String(row.id), 'delete', actor);
      deletedSiteIds.push(String(row.id));
    }

    return {
      cleared: true,
      deletedSiteIds,
      message: `已无损清理 ${deletedSiteIds.length} 个示例站点及其全部独占示例数据。`,
    };
  }

  async initDemoSite(actor?: RequestActor): Promise<{
    siteId: string;
    siteKey: string;
    siteName: string;
    summary: Record<string, number>;
  }> {
    // Idempotent reset: remove any existing demo site first without affecting real sites/providers
    await this.clearDemoSite(actor);

    const selfHealthUrl = (
      process.env.SELF_HEALTH_URL ||
      (process.env.PUBLIC_BASE_URL
        ? `${process.env.PUBLIC_BASE_URL.replace(/\/+$/, '')}/healthz`
        : 'http://127.0.0.1:8788/healthz')
    ).replace(/\/+$/, '');

    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Insert Demo Site
      const themeJson = {
        isDemo: true,
        shortName: '猎看官网',
        themeColor: '#0F62FE',
        position: 'right',
        brandTitle: '猎看科技 AI 客服顾问',
        welcome: '您好，欢迎访问猎看科技官网！我可以为您解答版本报价、一行代码接入、私有化部署与售后政策问题。',
        quickPrompts: [
          '产品有哪些版本和报价？',
          '如何用一行代码接入官网？',
          '申请企业私有化部署演示',
        ],
        spaTracking: true,
        hmacEnabled: false,
        kbScope: '猎看科技官网专属知识库',
        hostStyle: 'corp',
        routes: [
          { path: '/', title: '猎看科技官网 · 首页' },
          { path: '/pricing', title: '猎看科技官网 · 版本与报价' },
          { path: '/docs', title: '猎看科技官网 · 接入文档' },
        ],
      };

      const proactiveRules = [
        {
          id: 'rule_demo_pricing',
          path: '/pricing',
          dwellSec: 20,
          message: '正在对比专业版与企业版吗？我可以按您的站点数与日会话量给出 1 分钟选型建议。',
          enabled: true,
        },
        {
          id: 'rule_demo_docs',
          path: '/docs',
          dwellSec: 30,
          message: '接入脚本或 HMAC 验签遇到问题？告诉我您的前端框架，我给您对应示例。',
          enabled: true,
        },
      ];

      const marketingConfig = {
        personaName: '陈顾问',
        personaTitle: '企业解决方案专家',
        personaAvatar: 'consultant',
        personaTone: '专业亲切、自然像真人顾问，先解答问题再顺势提供免费诊断',
        valueHook: '免费 1 对 1 专属方案诊断与选型报价',
        slaText: '10 分钟内专属专家回电',
        leadTriggerTiming: 'intent_or_turn2',
        highIntentKeywords: [
          '价格',
          '报价',
          '费用',
          '方案',
          '私有化',
          '定制',
          '演示',
          '试用',
          '电话',
          '联系',
        ],
        customSystemPrompt:
          '当客户询问版本报价、私有化部署或具体业务接入时，先清晰说明核心价值与版本差异，再温和邀请留下手机号由架构师提供 1 对 1 免费方案评估。',
        leadFormConfig: {
          enabled: true,
          title: '留下您的手机号，安排专家免费方案诊断',
          subtitle: '10 分钟内专属架构师回电，仅用于本次咨询',
          phoneLabel: '手机号',
          phonePlaceholder: '请输入 11 位手机号',
          askName: true,
          askWechat: false,
          submitText: '立即预约免费诊断',
          privacyNote: '严格隐私保护 · 绝不向第三方泄露联系方式',
        },
        quickActions: [
          {
            id: 'qa_demo_phone',
            label: '咨询电话',
            icon: 'phone',
            actionType: 'instant_reply',
            payload: '欢迎随时致电猎看科技企业服务专线，专属顾问为您提供 1 对 1 选型与演示服务。',
            phoneNumber: '400-800-8820',
            serviceHours: '每日 09:00 - 21:00',
            enabled: true,
          },
          {
            id: 'qa_demo_lead',
            label: '免费方案诊断',
            icon: 'spark',
            actionType: 'open_lead_card',
            payload: '',
            enabled: true,
          },
          {
            id: 'qa_demo_pricing',
            label: '版本与报价',
            icon: 'tag',
            actionType: 'send_question',
            payload: '产品有哪些版本和报价？',
            enabled: true,
          },
          {
            id: 'qa_demo_private',
            label: '私有化部署',
            icon: 'shield',
            actionType: 'send_question',
            payload: '企业私有化部署支持哪些方式？',
            enabled: true,
          },
        ],
        persistVisitorHistory: false,
        showCitations: true,
      };

      const demoFaqConfig = normalizeSiteFaqConfig(
        {
          faqEnabled: true,
          portalEnabled: true,
          disabledAction: 'not_found',
          includeGlobalFaqs: true,
          embedWidget: true,
          portalTitle: '猎看科技 · 帮助中心',
          portalSubtitle: '基于权威知识库与真实客户咨询持续进化的官方 FAQ 帮助中心',
          homeUrl: 'https://demo.omnidesk.local',
          headerLinks: [
            { label: '产品官网', url: 'https://demo.omnidesk.local', external: true },
          ],
          themeKey: 'default',
        },
        '猎看科技官网',
        'demo.omnidesk.local',
      );

      const demoChatPageConfig = normalizeSiteChatPageConfig(
        {
          enabled: true,
          launchMode: 'embedded',
          openTarget: 'new_tab',
          mobileLaunchMode: 'same_tab',
          showPopoutButtonInWidget: true,
          layoutMode: 'centered_card',
          pageTitle: '猎看科技官网 - 专属在线咨询',
          headerTitle: '猎看科技正在为您服务',
          hotlinePhone: '400-800-8820',
          soundEnabledDefault: true,
          showNoticeBanner: true,
          noticeText:
            '您好！欢迎访问猎看科技，我们为您提供多站点 AI 客服接入、营销留电闭环与企业私有化部署整体方案。详情请拨打 ==400-800-8820== 免费获取架构评估。',
          showStatusTip: true,
          statusTipText: '当前由陈顾问（企业解决方案专家）实时在线服务 · 咨询内容严格保密',
          openingMessage:
            '您好！欢迎光临猎看科技\n我们为您提供 ==多站点一行代码接入==、==AI营销留电闭环==、==企业私有化部署== 等整体解决方案。\n\n**请拨打 ==400-800-8820==，或直接在下方留下手机号，可 ==免费获取== 1 对 1 专属方案与选型报价。**',
          showQuickPromptsBar: true,
          showInlinePhoneBar: true,
          inlinePhonePlaceholder: '输入电话号码',
          inlinePhoneButtonText: '电话联系',
          showSidebar: true,
          companyIntro:
            '欢迎来到猎看科技！专注企业级多站点 AI 客服与高转化营销留电中台，支持公有云即开即用与私有化独立部署，详情欢迎随时咨询专属顾问。',
          showSidebarHotline: true,
          showSidebarFaqs: true,
        },
        '猎看科技官网',
        'hybrid',
        { quickActions: marketingConfig.quickActions as never },
      );

      await client.query(
        `INSERT INTO sites (
           id, tenant_id, site_key, name, allowed_domains, hmac_secret_enc,
           theme_json, proactive_rules_json, chat_mode, marketing_config_json, faq_config_json, chat_page_config_json, status, is_demo
         ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, 'hybrid', $9::jsonb, $10::jsonb, $11::jsonb, 'active', TRUE)`,
        [
          DEMO_SITE_ID,
          DEFAULT_TENANT_ID,
          DEMO_SITE_KEY,
          '猎看科技官网',
          ['demo.omnidesk.local', '127.0.0.1:8788'],
          'whsec_demo_zhiyun_hmac_2026',
          JSON.stringify(themeJson),
          JSON.stringify(proactiveRules),
          JSON.stringify(marketingConfig),
          JSON.stringify(demoFaqConfig),
          JSON.stringify(demoChatPageConfig),
        ],
      );

      // 2. Insert 3 Knowledge Sources + Chunks bound strictly to [DEMO_SITE_ID]
      const kbDocs = [
        {
          id: DEMO_IDS.kbPricing,
          title: '猎看科技产品版本与报价说明',
          type: 'file',
          url: 'demo://zhiyun/pricing-2026.md',
          chunks: [
            '猎看科技智能客服系统提供三个版本：标准版（¥2,980/月，支持最多 2 个站点、50,000 次 AI 对话/月与标准混合检索）；专业版（¥6,800/月，支持最多 5 个站点、200,000 次 AI 对话/月、自动 FAQ 生成与质检分析）；企业版（按需定制，支持无限多品牌站点白标、HMAC 身份验签、AOP 业务流程护栏、MCP 连接器及私有化部署）。',
            '私有化部署支持 Docker Compose 与 Kubernetes 交付，数据 100% 留存于客户自有服务器，兼容对接内网 OpenAI 兼容网关（DeepSeek / Qwen / vLLM / Ollama），按节点授权与年度维保计费，可预约架构师 15 分钟内一对一评估。',
          ],
        },
        {
          id: DEMO_IDS.kbEmbed,
          title: '一行代码接入与 HMAC 验签指南',
          type: 'file',
          url: 'demo://zhiyun/embed-and-hmac.md',
          chunks: [
            '官网接入仅需在页面 </body> 前粘贴一行异步加载脚本：<script src="https://your-host/widget/omnidesk.js" data-site-key="sk_demo_zhiyun_01" async></script>。开启 SPA 路由自动监听后，React / Vue / Next.js 单页应用切换路由时会自动同步页面标题与路径上下文。',
            '如需识别已登录客户身份并解锁专属售后工具，请在宿主服务端使用站点 hmac_secret 对 userId + ":" + timestamp 计算 HMAC-SHA256 十六进制签名，并校验 5 分钟防重放时间窗；白名单域名需在「站点接入 -> 允许嵌入域名」中配置。',
          ],
        },
        {
          id: DEMO_IDS.kbRefund,
          title: '7 天无理由退款与超额减免 SOP',
          type: 'file',
          url: 'demo://zhiyun/refund-and-overage-sop.md',
          chunks: [
            '新购标准版或专业版套餐在付款后 7 日内且 AI 调用量低于套餐额度 15% 时，支持无理由全额极速退款；超期订单将按已使用自然日折算核退。',
            '关于按量超额计费减免：因客户测试脚本首次误触发导致的超额费用，金额 ≤ 500 元可由 AI 登记核销申请并自动建单；金额超过 500 元时必须触发金额风控护栏，无损携带上下文转人工财务与专属顾问复核审批。',
          ],
        },
      ];

      let chunk1Id: string | null = null;
      for (const doc of kbDocs) {
        await client.query(
          `INSERT INTO knowledge_sources (
             id, tenant_id, type, title, source_url, site_ids, audience, sync_status, chunk_count, last_indexed_at
           ) VALUES ($1, $2, $3, $4, $5, $6::uuid[], 'public', 'synced', $7, NOW())`,
          [doc.id, DEFAULT_TENANT_ID, doc.type, doc.title, doc.url, [DEMO_SITE_ID], doc.chunks.length],
        );

        for (let i = 0; i < doc.chunks.length; i++) {
          const chRes = await client.query(
            `INSERT INTO knowledge_chunks (
               tenant_id, source_id, site_ids, audience, content, metadata_json
             ) VALUES ($1, $2, $3::uuid[], 'public', $4, $5::jsonb)
             RETURNING id`,
            [
              DEFAULT_TENANT_ID,
              doc.id,
              [DEMO_SITE_ID],
              doc.chunks[i],
              JSON.stringify({ chunkIndex: i + 1, sourceTitle: doc.title }),
            ],
          );
          if (!chunk1Id && doc.id === DEMO_IDS.kbEmbed && i === 0) {
            chunk1Id = String(chRes.rows[0].id);
          }
        }
      }

      // 3. Insert 2 AOP Procedures bound strictly to [DEMO_SITE_ID]
      await client.query(
        `INSERT INTO procedures (
           id, tenant_id, name, site_ids, require_auth, trigger_desc, steps_md, guardrails_json, enabled
         ) VALUES
         ($1, $2, $3, $4::uuid[], FALSE, $5, $6, $7::jsonb, TRUE),
         ($8, $2, $9, $4::uuid[], TRUE, $10, $11, $12::jsonb, TRUE)`,
        [
          DEMO_IDS.procSales,
          DEFAULT_TENANT_ID,
          '售前企业版留资与演示预约',
          [DEMO_SITE_ID],
          '当访客咨询企业版定制报价、私有化部署或预约产品演示时触发',
          '1. 简明对比专业版与企业版核心差异（多站点白标、私有化交付、MCP 工具）\n2. 询问对方预计接入站点数、团队规模与留资方式（手机号或企业邮箱）\n3. 承诺方案架构师 15 分钟内联系并推送评估清单',
          JSON.stringify({
            summary: '严禁口头承诺未授权折扣，定制报价须由架构师确认',
            hitCount: 12,
            toolNames: ['gateway_health_probe'],
          }),
          DEMO_IDS.procRefund,
          '账单超额核查与退款护栏',
          '当访客反馈账单超额扣费、申请额度减免或 7 天退款时触发',
          '1. 核对订单或账单周期，说明 7 天无理由退款及首次脚本误触发减免规则\n2. 若减免/退款金额 ≤ 500 元，引导登记原因并生成售后单\n3. 若金额 > 500 元，立即触发财务审批护栏并无缝转人工坐席处理',
          JSON.stringify({
            summary: '金额超过 500 元强制拦截自动承诺并转人工财务审批',
            hitCount: 5,
            toolNames: [],
          }),
        ],
      );

      // 4. Insert 1 Live-Probable Connector bound strictly to [DEMO_SITE_ID]
      await client.query(
        `INSERT INTO connectors (
           id, tenant_id, type, name, endpoint, auth_config_enc, schema_json, timeout_ms, enabled, site_ids
         ) VALUES ($1, $2, 'rest', 'gateway_health_probe', $3, 'None (自检健康端点)', $4::jsonb, 5000, TRUE, $5::uuid[])`,
        [
          DEMO_IDS.connHealth,
          DEFAULT_TENANT_ID,
          selfHealthUrl,
          JSON.stringify({
            description: '示例站点网关连通性自检连接器（指向本系统 /healthz，点击「探活测试」即刻真实返回 HTTP 200）',
            health: 'untested',
            callsToday: 0,
            latencyMs: null,
          }),
          [DEMO_SITE_ID],
        ],
      );

      // 5. Insert 4 Business Keywords bound strictly to site_id = DEMO_SITE_ID
      const kwSeed = [
        {
          keyword: '版本报价',
          category: '价格方案',
          synonyms: ['怎么收费', '套餐区别', '企业版价格', '专业版'],
          priority: 'high',
          intentHint: '清晰说明标准版/专业版/企业版差异及站点数、调用量配额。',
          hitCount: 14,
        },
        {
          keyword: '一行代码接入',
          category: '技术接入',
          synonyms: ['Widget嵌入', 'SPA路由同步', 'HMAC验签', '官网安装'],
          priority: 'high',
          intentHint: '提供 script 嵌入代码片段、SPA 自动监听与 HMAC-SHA256 验签说明。',
          hitCount: 19,
        },
        {
          keyword: '私有化部署',
          category: '转化核心词',
          synonyms: ['本地部署', 'Docker交付', 'K8s部署', '内网大模型'],
          priority: 'high',
          intentHint: '强调 Docker/K8s 交付、数据 100% 留存内网及内网 OpenAI 兼容网关接入。',
          hitCount: 11,
        },
        {
          keyword: '退款与减免',
          category: '售后政策',
          synonyms: ['超额扣费', '7天无理由', '额度核销', '财务审批'],
          priority: 'medium',
          intentHint: '明确 7 日内 <15% 调用量全额退款；超额减免 >500 元需转人工财务审批。',
          hitCount: 6,
        },
      ];

      const kwMap = new Map<string, string>();
      for (const kw of kwSeed) {
        const kwRes = await client.query(
          `INSERT INTO business_keywords (
             tenant_id, site_id, keyword, category, synonyms, priority, intent_hint, hit_count, enabled
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
           RETURNING id`,
          [
            DEFAULT_TENANT_ID,
            DEMO_SITE_ID,
            kw.keyword,
            kw.category,
            kw.synonyms,
            kw.priority,
            kw.intentHint,
            kw.hitCount,
          ],
        );
        kwMap.set(kw.keyword, String(kwRes.rows[0].id));
      }

      // 6. Insert 5 Visitors + 5 Conversations (including 2 realistic unconverted engaged samples) + Messages + QA Evaluations + Sample Lead bound strictly to DEMO_SITE_ID
      await client.query(
        `INSERT INTO visitors (
           id, tenant_id, site_id, external_user_id, visitor_uid, visit_count, hmac_verified, name, email, attributes_json, last_page_url
         ) VALUES
         ($1, $2, $3, 'demo_u_01', 'vid_demo_lin_01', 1, TRUE, '林致远（前端负责人）', 'lin@zhiyun-demo.cn', $4::jsonb, 'https://demo.omnidesk.local/docs'),
         ($5, $2, $3, 'demo_u_02', 'vid_demo_zhou_02', 2, TRUE, '周明轩（运营总监）', 'zhou@zhiyun-demo.cn', $6::jsonb, 'https://demo.omnidesk.local/pricing'),
         ($7, $2, $3, NULL, 'vid_demo_shen_03', 2, FALSE, '沈清岚（架构评估）', 'shen@zhiyun-demo.cn', $8::jsonb, 'https://demo.omnidesk.local/pricing'),
         ($9, $2, $3, NULL, 'vid_demo_zheng_04', 1, FALSE, '郑嘉禾（政企采购评估）', 'guest@visitor.local', $10::jsonb, 'https://demo.omnidesk.local/pricing'),
         ($11, $2, $3, NULL, 'vid_demo_chen_05', 1, FALSE, '陈书瑶（品牌增长负责）', 'guest@visitor.local', $12::jsonb, 'https://demo.omnidesk.local/solutions')`,
        [
          DEMO_IDS.visitor1,
          DEFAULT_TENANT_ID,
          DEMO_SITE_ID,
          JSON.stringify({ plan: '专业版客户', dwellTime: '03分12秒' }),
          DEMO_IDS.visitor2,
          JSON.stringify({ plan: '企业版试用', dwellTime: '05分40秒' }),
          DEMO_IDS.visitor3,
          JSON.stringify({ plan: '官网访客', dwellTime: '02分18秒', phone: '138****8001' }),
          DEMO_IDS.visitor4,
          JSON.stringify({ plan: '官网高意向访客', dwellTime: '04分36秒' }),
          DEMO_IDS.visitor5,
          JSON.stringify({ plan: '官网访客', dwellTime: '03分05秒' }),
        ],
      );

      await client.query(
        `INSERT INTO conversations (
           id, tenant_id, site_id, visitor_id, status, ai_confidence_avg, sentiment, summary, resolved_by,
           lead_captured, entry_channel, visitor_turn_count, ai_turn_count, lead_card_shown_count, lead_card_first_turn,
           high_intent_hit, lead_objection_hit, last_visitor_message, created_at, updated_at
         ) VALUES
         ($1, $2, $3, $4, 'ai_active', 0.94, '满意', '咨询官网一行代码接入及 React SPA 路由上下文同步，AI 引用接入指南完成解答', 'ai',
          FALSE, 'widget_embedded', 1, 1, 0, NULL, FALSE, FALSE,
          '你好，我们官网是 React 单页应用，怎么用一行代码接入你们的智能客服？切换页面路由时会自动同步吗？',
          NOW() - INTERVAL '2 hours', NOW() - INTERVAL '95 minutes'),
         ($5, $2, $3, $6, 'handoff_pending', 0.62, '焦急', '反馈测试脚本误触发导致账单超额 1,280 元申请减免，触发 500 元金额护栏待人工接管', NULL,
          FALSE, 'widget_embedded', 1, 1, 0, NULL, FALSE, FALSE,
          '昨晚我们测试脚本死循环多调了很多次接口，账单多扣了 1,280 元超额费，这是首次误触发能帮我减免核销吗？',
          NOW() - INTERVAL '25 minutes', NOW() - INTERVAL '10 minutes'),
         ($7, $2, $3, $8, 'resolved', 0.88, '高意向', '咨询私有化部署版本报价并留下手机号预约架构师 1 对 1 评估', 'ai',
          TRUE, 'standalone_direct', 1, 1, 1, 1, TRUE, FALSE,
          '请问企业版支持私有化部署吗？另外如果客户机房完全断网，离线镜像包和向量模型怎么同步更新？',
          NOW() - INTERVAL '1 day', NOW() - INTERVAL '18 hours'),
         ($9, $2, $3, $10, 'ai_active', 0.89, '平和', '连续 3 轮深入咨询专业版与企业版报价差异、多站点席位计费及实施周期，AI 两次弹出留电卡但访客未填写静默离开', NULL,
          FALSE, 'widget_embedded', 3, 3, 2, 1, TRUE, FALSE,
          '那如果今年先上专业版，明年业务量大了升级到私有化企业版，历史知识库和会话数据能平滑迁移吗？',
          NOW() - INTERVAL '5 hours', NOW() - INTERVAL '4 hours'),
         ($11, $2, $3, $12, 'ai_active', 0.91, '平和', '咨询独立对话页与悬浮挂件 PC/移动端双端分流方案，表示暂不方便接听电话、希望先在线了解对比', NULL,
          FALSE, 'standalone_direct', 2, 2, 0, NULL, TRUE, TRUE,
          '我先在线了解一下功能和方案对比就行，暂时不方便留手机号，别打电话哈。',
          NOW() - INTERVAL '8 hours', NOW() - INTERVAL '7 hours')`,
        [
          DEMO_IDS.conv1,
          DEFAULT_TENANT_ID,
          DEMO_SITE_ID,
          DEMO_IDS.visitor1,
          DEMO_IDS.conv2,
          DEMO_IDS.visitor2,
          DEMO_IDS.conv3,
          DEMO_IDS.visitor3,
          DEMO_IDS.conv4,
          DEMO_IDS.visitor4,
          DEMO_IDS.conv5,
          DEMO_IDS.visitor5,
        ],
      );

      await client.query(
        `INSERT INTO leads (
           tenant_id, site_id, conversation_id, visitor_id, phone, wechat, name,
           company, city, budget, intent_level, lead_score, tags_json, custom_fields_json,
           raw_payload_json, clean_status, ai_confidence, ai_cleaned_at, clean_notes, clean_mode,
           source_url, capture_channel, intent_summary, status, submit_count, notes, created_at, updated_at
         ) VALUES (
           $1, $2, $3, $4, '13800138001', '13800138001', '沈清岚',
           '星图云科技有限公司', '深圳', '10-20万/年', 'A', 92,
           '["私有化部署","高意向","企业客户"]'::jsonb,
           '{"team_size":"50-200人","deploy_mode":"私有化离线镜像"}'::jsonb,
           '{"latest":{"phone":"138 0013 8001","wechat":"同手机号","name":"沈清岚","rawText":"我们是深圳星图云科技，50多人团队，想看私有化部署方案，预算10-20万左右，手机138 0013 8001同微"}}'::jsonb,
           'cleaned', 0.96, NOW() - INTERVAL '18 hours',
           '已规范化手机号，识别「同微」自动回填微信号，并从对话提取公司、城市、预算与私有化部署需求',
           'ai:demo-preset',
           'https://demo.omnidesk.local/pricing', 'inline_card',
           '深圳星图云科技咨询企业版私有化部署与离线镜像方案，预算 10-20 万，预约架构师 1 对 1 评估',
           'new', 1, '示例线索：可体验 AI 重新清洗、字段编辑、原始对比与 CSV 导出', NOW() - INTERVAL '18 hours', NOW() - INTERVAL '18 hours'
         )`,
        [DEFAULT_TENANT_ID, DEMO_SITE_ID, DEMO_IDS.conv3, DEMO_IDS.visitor3],
      );

      // Messages for Conv 1 (AI solved with real citation)
      const conv1AiReply =
        '您好！只需在页面 `</body>` 标签前引入一行异步脚本并填入站点 Key（`sk_demo_zhiyun_01`）即可完成接入。\n\n在「站点接入」中开启 **SPA 路由自动监听** 后，脚本会自动监听 `pushState / popstate` 事件，实时把访客当前页面标题与 URL 同步给 AI 与坐席，无需手动埋点。';
      await client.query(
        `INSERT INTO messages (conversation_id, sender_type, content, citations_json, tool_calls_json, confidence, created_at)
         VALUES
         ($1, 'visitor', '你好，我们官网是 React 单页应用，怎么用一行代码接入你们的智能客服？切换页面路由时会自动同步吗？', '[]'::jsonb, '[]'::jsonb, NULL, NOW() - INTERVAL '100 minutes'),
         ($1, 'ai', $3, $2::jsonb, '[]'::jsonb, 0.94, NOW() - INTERVAL '95 minutes')`,
        [
          DEMO_IDS.conv1,
          JSON.stringify([
            {
              chunkId: chunk1Id || DEMO_IDS.kbEmbed,
              title: '一行代码接入与 HMAC 验签指南',
              score: 0.94,
            },
          ]),
          conv1AiReply,
        ],
      );

      // Messages for Conv 2 (Handoff pending - refund guardrail > 500 CNY)
      await client.query(
        `INSERT INTO messages (conversation_id, sender_type, content, citations_json, tool_calls_json, confidence, created_at)
         VALUES
         ($1, 'visitor', '昨晚我们测试脚本死循环多调了很多次接口，账单多扣了 1,280 元超额费，这是首次误触发能帮我减免核销吗？', '[]'::jsonb, '[]'::jsonb, NULL, NOW() - INTERVAL '20 minutes'),
         ($1, 'ai', '非常理解您的情况。根据《7 天无理由退款与超额减免 SOP》，首次测试脚本误触发产生的超额费用可以申请核销；由于本次涉及金额为 **1,280 元（超过 500 元自动核销上限）**，我已为您整理好上下文并转接人工专属顾问与财务复核处理。', '[]'::jsonb, $2::jsonb, 0.62, NOW() - INTERVAL '15 minutes'),
         ($1, 'system', '触发 AOP 护栏「账单超额核查与退款护栏」：减免金额 ¥1,280 超出 ¥500 阈值，已转人工待接管队列', '[]'::jsonb, '[]'::jsonb, NULL, NOW() - INTERVAL '12 minutes')`,
        [
          DEMO_IDS.conv2,
          JSON.stringify([
            {
              name: 'guardrail_amount_check',
              args: '{"amountCny": 1280, "refundCapCny": 500}',
              result: '超出 ¥500 自动核销阈值，触发转人工财务复核护栏',
              status: 'handoff_triggered',
            },
          ]),
        ],
      );

      // Messages for Conv 3 (Resolved + QA Evaluated with 1 Knowledge Gap)
      await client.query(
        `INSERT INTO messages (conversation_id, sender_type, content, citations_json, tool_calls_json, confidence, lead_card_shown, created_at)
         VALUES
         ($1, 'visitor', '请问企业版支持私有化部署吗？另外如果客户机房完全断网，离线镜像包和向量模型怎么同步更新？', '[]'::jsonb, '[]'::jsonb, NULL, FALSE, NOW() - INTERVAL '19 hours'),
         ($1, 'ai', '支持！企业版提供 Docker Compose 与 Kubernetes 私有化交付，数据 100% 留存自有服务器并可对接内网大模型网关。\n\n关于完全断网机房的离线镜像包增量同步与本地向量模型更新清单，目前知识库暂无详细操作手册，建议在下方留下手机号或企业邮箱，由方案架构师发送完整《离线交付清单》。', '[]'::jsonb, '[]'::jsonb, 0.78, TRUE, NOW() - INTERVAL '18 hours')`,
        [DEMO_IDS.conv3],
      );

      // Messages for Conv 4 (3-turn pricing/upgrade consultation, AI showed lead card twice, visitor left without filling -> card_ignored)
      await client.query(
        `INSERT INTO messages (conversation_id, sender_type, content, citations_json, tool_calls_json, confidence, lead_card_shown, created_at)
         VALUES
         ($1, 'visitor', '你好，我们集团有 6 个子品牌网站想统一接入 AI 客服，专业版和企业版大概怎么收费？', '[]'::jsonb, '[]'::jsonb, NULL, FALSE, NOW() - INTERVAL '295 minutes'),
         ($1, 'ai', '您好！针对多品牌多站点统一运营场景：\n- **专业版（¥6,800/月）**：支持最多 5 个站点接入、独立知识库隔离与双模式留电；\n- **企业版（按需定制）**：不限站点数，支持 Docker/K8s 私有化交付与专属域名绑定。\n\n您有 6 个子品牌官网，可以在下方留下手机号，安排专属方案顾问 10 分钟内回电为您核算集团多站点阶梯报价。', '[]'::jsonb, '[]'::jsonb, 0.92, TRUE, NOW() - INTERVAL '294 minutes'),
         ($1, 'visitor', '坐席数量有限制吗？我们大概有 12 个销售和客服轮流跟进线索。', '[]'::jsonb, '[]'::jsonb, NULL, FALSE, NOW() - INTERVAL '280 minutes'),
         ($1, 'ai', '专业版默认包含 10 个协同坐席（可按需增购），企业版支持不限坐席与细粒度角色权限管理。需要我为您预约顾问发一份《多站点选型与费用对比表》吗？在下方留个手机号即可。', '[]'::jsonb, '[]'::jsonb, 0.89, TRUE, NOW() - INTERVAL '279 minutes'),
         ($1, 'visitor', '那如果今年先上专业版，明年业务量大了升级到私有化企业版，历史知识库和会话数据能平滑迁移吗？', '[]'::jsonb, '[]'::jsonb, NULL, FALSE, NOW() - INTERVAL '242 minutes'),
         ($1, 'ai', '完全支持无缝迁移！云端专业版的知识切片、FAQ 文档、提示词版本及历史会话/线索台账均可一键整库导出并迁入私有化实例，业务零中断。', '[]'::jsonb, '[]'::jsonb, 0.87, FALSE, NOW() - INTERVAL '240 minutes')`,
        [DEMO_IDS.conv4],
      );

      // Messages for Conv 5 (2-turn consultation with explicit phone objection -> objection)
      await client.query(
        `INSERT INTO messages (conversation_id, sender_type, content, citations_json, tool_calls_json, confidence, lead_card_shown, created_at)
         VALUES
         ($1, 'visitor', '独立对话页和网页右下角悬浮窗可以按 PC 端和手机端自动分流吗？另外推广落地页怎么接？', '[]'::jsonb, '[]'::jsonb, NULL, FALSE, NOW() - INTERVAL '475 minutes'),
         ($1, 'ai', '可以的！后台支持按站点配置 **PC/移动双端智能分流**（例如 PC 官网跳转 1080px 双栏独立对话页展示品牌背书，手机端保持轻量全屏对话），同时可直接生成免 SDK 推广直链与高清二维码投放到广告落地页或公众号菜单。', '[]'::jsonb, '[]'::jsonb, 0.93, FALSE, NOW() - INTERVAL '474 minutes'),
         ($1, 'visitor', '我先在线了解一下功能和方案对比就行，暂时不方便留手机号，别打电话哈。', '[]'::jsonb, '[]'::jsonb, NULL, FALSE, NOW() - INTERVAL '422 minutes'),
         ($1, 'ai', '完全没关系，您先在线问我就好，绝不会电话打扰您！您目前更关注线索自动提取清洗，还是多站点知识库隔离？我直接用文字为您详细介绍。', '[]'::jsonb, '[]'::jsonb, 0.90, FALSE, NOW() - INTERVAL '420 minutes')`,
        [DEMO_IDS.conv5],
      );

      // QA Evaluations (2 records: Conv1 high score, Conv3 with 1 knowledge gap)
      await client.query(
        `INSERT INTO qa_evaluations (
           tenant_id, conversation_id, accuracy_score, tone_score, compliance_score,
           resolved, knowledge_gap_topic, intent_category, tags_json, summary,
           reasoning, suggested_faq_question, analysis_mode, created_at
         ) VALUES
         ($1, $2, 96, 95, 98, TRUE, NULL, '技术接入', $3::jsonb,
          '准确引用接入文档回答了一行代码嵌入与 SPA 路由同步机制',
          '回复清晰引用了官方文档，无幻觉，步骤明确。', NULL, 'ai', NOW() - INTERVAL '90 minutes'),
         ($1, $4, 84, 92, 96, TRUE, '断网机房离线镜像包与向量模型更新方案', '售前咨询', $5::jsonb,
          '已正确解答私有化部署方式，但缺少完全断网环境下的离线镜像同步手册',
          '私有化交付部分准确，离线更新细节因知识库缺失做了诚实兜底，建议补充标准 FAQ。',
          '企业私有化部署在完全断网机房如何导入离线镜像包与向量模型？', 'ai', NOW() - INTERVAL '17 hours')`,
        [
          DEFAULT_TENANT_ID,
          DEMO_IDS.conv1,
          JSON.stringify(['一行代码接入', 'SPA路由同步']),
          DEMO_IDS.conv3,
          JSON.stringify(['私有化部署', '知识缺口']),
        ],
      );

      // 7. Insert 2 Published FAQ Documents (+ Revisions + Generation Jobs) bound to DEMO_SITE_ID
      const publicBase = (process.env.PUBLIC_BASE_URL || 'http://127.0.0.1:8788').replace(/\/+$/, '');
      const faqSeed = [
        {
          slug: 'demo-zhiyun-pricing-and-private-deploy',
          question: '猎看科技客服系统各版本如何计费？支持私有化部署吗？',
          summary:
            '提供标准版（¥2,980/月）、专业版（¥6,800/月）与企业版（按需定制）；企业版原生支持 Docker/Kubernetes 私有化部署及内网大模型网关对接。',
          answerMd: [
            '## 版本与报价对比',
            '',
            '- **标准版（¥2,980/月）**：支持最多 2 个站点、50,000 次 AI 对话/月与标准混合检索。',
            '- **专业版（¥6,800/月）**：支持最多 5 个站点、200,000 次 AI 对话/月、自动 FAQ 生成与质检分析。',
            '- **企业版（按需定制）**：支持无限多站点白标、HMAC 身份验签、AOP 业务流程护栏与 MCP 连接器。',
            '',
            '## 私有化部署说明',
            '',
            '支持 **Docker Compose** 与 **Kubernetes** 交付，数据 100% 留存客户自有环境，兼容对接 DeepSeek / Qwen / vLLM / Ollama 等内网 OpenAI 兼容网关。',
          ].join('\n'),
          category: '价格方案',
          keywords: ['版本报价', '私有化部署'],
          keywordIds: [kwMap.get('版本报价'), kwMap.get('私有化部署')].filter((v): v is string => Boolean(v)),
          convId: DEMO_IDS.conv3,
          kbId: DEMO_IDS.kbPricing,
          views: 86,
          yes: 15,
        },
        {
          slug: 'demo-zhiyun-one-line-embed-spa-guide',
          question: '如何用一行代码将智能客服接入官网与单页应用（React / Vue / Next.js）？',
          summary:
            '在页面 </body> 前嵌入 omnidesk.js 并配置 data-site-key 即可；开启 SPA 路由监听后自动同步页面 URL 与标题上下文。',
          answerMd: [
            '## 一行代码快速接入',
            '',
            '在网站公共模板的 `</body>` 前粘贴以下代码：',
            '',
            '```html',
            `<script src="${publicBase}/widget/omnidesk.js" data-site-key="sk_demo_zhiyun_01" async></script>`,
            '```',
            '',
            '## 单页应用路由同步',
            '',
            '在「站点接入」中保持 **SPA 路由自动监听** 开启，脚本将自动感知 `pushState` 与 `popstate` 路由变化，无需手工埋点。',
          ].join('\n'),
          category: '技术接入',
          keywords: ['一行代码接入'],
          keywordIds: [kwMap.get('一行代码接入')].filter((v): v is string => Boolean(v)),
          convId: DEMO_IDS.conv1,
          kbId: DEMO_IDS.kbEmbed,
          views: 112,
          yes: 21,
        },
      ];

      for (const f of faqSeed) {
        const html = renderSafeMarkdownToHtml(f.answerMd);
        const fRes = await client.query(
          `INSERT INTO faq_documents (
             tenant_id, site_id, slug, question, summary, answer_md, answer_html,
             category, keywords, keyword_ids, audience, status, version, confidence,
             source_conversation_ids, source_kb_ids, question_hit_count, page_views,
             helpful_yes, helpful_no, published_at
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7,
             $8, $9, $10::uuid[], 'public', 'published', 1, 0.95,
             $11::uuid[], $12::uuid[], 5, $13,
             $14, 0, NOW()
           )
           RETURNING id`,
          [
            DEFAULT_TENANT_ID,
            DEMO_SITE_ID,
            f.slug,
            f.question,
            f.summary,
            f.answerMd,
            html,
            f.category,
            f.keywords,
            f.keywordIds,
            [f.convId],
            [f.kbId],
            f.views,
            f.yes,
          ],
        );
        const faqId = String(fRes.rows[0].id);

        const revRes = await client.query(
          `INSERT INTO faq_revisions (
             tenant_id, faq_id, version, action, trigger_source, trigger_conversation_id,
             change_summary, new_question, new_answer_md, status, created_by
           ) VALUES ($1, $2, 1, 'create', 'conversation', $3, $4, $5, $6, 'applied', 'demo-initializer')
           RETURNING id`,
          [
            DEFAULT_TENANT_ID,
            faqId,
            f.convId,
            '示例站点初始化：基于猎看科技官网核心知识与高频对话自动生成',
            f.question,
            f.answerMd,
          ],
        );

        await client.query(
          `INSERT INTO faq_generation_jobs (
             tenant_id, trigger_type, conversation_id, site_id, analyzed_message_count,
             input_text, extracted_question, matched_keywords, candidate_faqs_json,
             decision, decision_reason, target_faq_id, revision_id, confidence, engine_mode, status
           ) VALUES ($1, 'batch_scan', $2, $3, 2, $4, $5, $6, '[]'::jsonb, 'create', $7, $8, $9, 0.95, 'demo-seed', 'completed')`,
          [
            DEFAULT_TENANT_ID,
            f.convId,
            DEMO_SITE_ID,
            f.question,
            f.question,
            f.keywords,
            '基于示例站点知识源与典型访客提问自动生成并发布公开 FAQ 页面',
            faqId,
            revRes.rows[0]?.id || null,
          ],
        );
      }

      // 8. Insert 2 FAQ Candidates (Drafts) bound strictly to [DEMO_SITE_ID]
      await client.query(
        `INSERT INTO faq_candidates (
           id, tenant_id, site_ids, audience, question, similar_questions_json, answer,
           origin_type, origin_refs_json, duplicate_score, status
         ) VALUES
         ($1, $2, $3::uuid[], 'public', $4, $5::jsonb, $6, 'source', $7::jsonb, 0.18, 'draft'),
         ($8, $2, $3::uuid[], 'public', $9, $10::jsonb, $11, 'gap', $12::jsonb, 0.12, 'draft')`,
        [
          DEMO_IDS.cand1,
          DEFAULT_TENANT_ID,
          [DEMO_SITE_ID],
          '测试脚本误触发导致账单超额扣费，如何申请减免？',
          JSON.stringify(['超额计费能退吗', '测试脚本跑超了怎么核销']),
          '首次因测试脚本误触发导致的超额费用可申请减免：金额 ≤ 500 元可直接联系 AI 登记自动建单核销；金额超过 500 元将自动触发财务审批护栏并转人工专属顾问复核处理。',
          JSON.stringify([{ sourceId: DEMO_IDS.kbRefund, sourceTitle: '7 天无理由退款与超额减免 SOP' }]),
          DEMO_IDS.cand2,
          '企业私有化部署在完全断网机房如何导入离线镜像包与向量模型？',
          JSON.stringify(['内网无外网怎么部署', '离线环境如何更新镜像']),
          '猎看科技企业版提供标准离线交付包（含 Docker 镜像 tar 包、数据库迁移脚本及本地 Embedding 模型权重）。实施团队可通过离线介质导入私有镜像仓库，并按季度获取增量离线补丁包。',
          JSON.stringify([DEMO_IDS.conv3]),
        ],
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const summary = {
      sites: 1,
      knowledgeSources: 3,
      procedures: 2,
      connectors: 1,
      keywords: 4,
      publishedFaqs: 2,
      faqDrafts: 2,
      conversations: 3,
      leads: 1,
      qaEvaluations: 2,
    };

    await this.audit.log({
      actor,
      action: 'sites.demo.init',
      resourceType: 'site',
      resourceId: DEMO_SITE_ID,
      summary: '初始化标准示例站点「猎看科技官网」及全链路闭环示例数据',
      meta: summary,
    });

    return {
      siteId: DEMO_SITE_ID,
      siteKey: DEMO_SITE_KEY,
      siteName: '猎看科技官网',
      summary,
    };
  }
}
