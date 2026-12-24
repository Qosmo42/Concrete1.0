import { Pool } from 'pg';
import { DEFAULT_TENANT_ID } from './database.service.js';
import { renderSafeMarkdownToHtml } from '../lib/faq-markdown.js';

const SITE_IDS = {
  corp: '22222222-2222-4222-8222-222222222201',
  saas: '22222222-2222-4222-8222-222222222202',
  docs: '22222222-2222-4222-8222-222222222203',
  shop: '22222222-2222-4222-8222-222222222204',
};

const CONV_IDS = {
  c2: '44444444-4444-4444-8444-444444444402',
  c3: '44444444-4444-4444-8444-444444444403',
  c4: '44444444-4444-4444-8444-444444444404',
};

const KB_IDS = {
  k1: '77777777-7777-4777-8777-777777777701',
  k4: '77777777-7777-4777-8777-777777777704',
  k5: '77777777-7777-4777-8777-777777777705',
};

export const DEFAULT_FAQ_AUTOMATION_POLICY = {
  autoTriggerOnResolve: true,
  autoPublishEnabled: true,
  autoPublishConfidence: 0.85,
  requireReviewForUpdates: false,
  duplicateSimilarityThreshold: 0.56,
  syncToKnowledgeBase: true,
};

export async function ensureFaqSchema(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS business_keywords (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      site_id UUID REFERENCES sites(id) ON DELETE CASCADE,
      keyword TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '产品能力',
      synonyms TEXT[] NOT NULL DEFAULT '{}',
      priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
      intent_hint TEXT NOT NULL DEFAULT '',
      hit_count INTEGER NOT NULL DEFAULT 0,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_business_keywords_tenant_site ON business_keywords(tenant_id, site_id);
    CREATE INDEX IF NOT EXISTS idx_business_keywords_synonyms ON business_keywords USING GIN (synonyms);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_business_keywords_tenant_site_kw
      ON business_keywords (tenant_id, COALESCE(site_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(keyword));

    CREATE TABLE IF NOT EXISTS faq_documents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      site_id UUID REFERENCES sites(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      question TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      answer_md TEXT NOT NULL,
      answer_html TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '常见问题',
      keywords TEXT[] NOT NULL DEFAULT '{}',
      keyword_ids UUID[] NOT NULL DEFAULT '{}',
      audience TEXT NOT NULL DEFAULT 'public' CHECK (audience IN ('public', 'authenticated', 'vip')),
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'published', 'archived')),
      version INTEGER NOT NULL DEFAULT 1,
      confidence NUMERIC(4, 3) NOT NULL DEFAULT 0.85,
      source_conversation_ids UUID[] NOT NULL DEFAULT '{}',
      source_kb_ids UUID[] NOT NULL DEFAULT '{}',
      knowledge_source_id UUID REFERENCES knowledge_sources(id) ON DELETE SET NULL,
      storage_md_url TEXT,
      storage_html_url TEXT,
      question_hit_count INTEGER NOT NULL DEFAULT 1,
      page_views INTEGER NOT NULL DEFAULT 0,
      helpful_yes INTEGER NOT NULL DEFAULT 0,
      helpful_no INTEGER NOT NULL DEFAULT 0,
      embedding vector(1536),
      tsv tsvector GENERATED ALWAYS AS (
        to_tsvector('simple', coalesce(question, '') || ' ' || coalesce(summary, '') || ' ' || coalesce(answer_md, ''))
      ) STORED,
      published_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (tenant_id, slug)
    );
    CREATE INDEX IF NOT EXISTS idx_faq_documents_tenant_status ON faq_documents(tenant_id, status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_faq_documents_site_audience ON faq_documents(site_id, audience, status);
    CREATE INDEX IF NOT EXISTS idx_faq_documents_keywords ON faq_documents USING GIN (keywords);
    CREATE INDEX IF NOT EXISTS idx_faq_documents_tsv ON faq_documents USING GIN (tsv);

    CREATE TABLE IF NOT EXISTS faq_revisions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      faq_id UUID NOT NULL REFERENCES faq_documents(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('create', 'ai_enrich', 'manual_edit', 'rollback')),
      trigger_source TEXT NOT NULL DEFAULT 'conversation',
      trigger_conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
      change_summary TEXT NOT NULL DEFAULT '',
      prev_question TEXT,
      prev_answer_md TEXT,
      new_question TEXT NOT NULL,
      new_answer_md TEXT NOT NULL,
      diff_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      status TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'pending_approval', 'rejected')),
      created_by TEXT NOT NULL DEFAULT 'ai-faq-agent',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_faq_revisions_faq_created ON faq_revisions(faq_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_faq_revisions_tenant_status ON faq_revisions(tenant_id, status, created_at DESC);

    CREATE TABLE IF NOT EXISTS faq_generation_jobs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      trigger_type TEXT NOT NULL CHECK (trigger_type IN ('auto_on_resolve', 'auto_idle_sweep', 'auto_on_lead', 'manual_conversation', 'batch_scan', 'manual_question', 'keyword_gap')),
      conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
      site_id UUID REFERENCES sites(id) ON DELETE SET NULL,
      analyzed_message_count INTEGER NOT NULL DEFAULT 0,
      input_text TEXT NOT NULL DEFAULT '',
      extracted_question TEXT NOT NULL DEFAULT '',
      matched_keywords TEXT[] NOT NULL DEFAULT '{}',
      candidate_faqs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      decision TEXT NOT NULL CHECK (decision IN ('create', 'update', 'skip')),
      decision_reason TEXT NOT NULL DEFAULT '',
      target_faq_id UUID REFERENCES faq_documents(id) ON DELETE SET NULL,
      revision_id UUID REFERENCES faq_revisions(id) ON DELETE SET NULL,
      confidence NUMERIC(4, 3),
      engine_mode TEXT NOT NULL DEFAULT 'hybrid-rag-deterministic',
      status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'failed')),
      error_message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_faq_jobs_tenant_created ON faq_generation_jobs(tenant_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_faq_jobs_conversation ON faq_generation_jobs(conversation_id, created_at DESC);
  `);
}

export async function seedFaqDefaults(pool: Pool): Promise<{ seeded: boolean; message: string }> {
  const kwCountRes = await pool.query(
    `SELECT COUNT(*)::int AS cnt FROM business_keywords WHERE tenant_id = $1`,
    [DEFAULT_TENANT_ID],
  );
  if (Number(kwCountRes.rows[0]?.cnt ?? 0) > 0) {
    return { seeded: false, message: 'FAQ & business keywords already initialized.' };
  }

  // Ensure default faqAutomation exists in tenant policy
  await pool.query(
    `UPDATE tenants
     SET model_policy_json = jsonb_set(
       COALESCE(model_policy_json, '{}'::jsonb),
       '{faqAutomation}',
       COALESCE(model_policy_json->'faqAutomation', $1::jsonb),
       true
     )
     WHERE id = $2`,
    [JSON.stringify(DEFAULT_FAQ_AUTOMATION_POLICY), DEFAULT_TENANT_ID],
  );

  // Resolve existing sites so foreign keys never fail even on customized DBs
  const sitesRes = await pool.query(`SELECT id FROM sites WHERE tenant_id = $1`, [DEFAULT_TENANT_ID]);
  const validSites = new Set(sitesRes.rows.map((r) => String(r.id)));
  const safeSite = (id: string | null) => (id && validSites.has(id) ? id : null);

  const seedKeywords = [
    // 企业官网核心转化词
    {
      siteId: safeSite(SITE_IDS.corp),
      keyword: '私有化部署',
      category: '转化核心词',
      synonyms: ['本地部署', '独立部署', '内网部署', 'Kubernetes部署', 'Docker交付'],
      priority: 'high',
      intentHint: '强调支持 Docker Compose / Kubernetes 交付、对接内网大模型网关、数据 100% 留存客户自有环境，按节点授权与年度维保计费。',
      hitCount: 18,
    },
    {
      siteId: safeSite(SITE_IDS.corp),
      keyword: '多站点白标管理',
      category: '产品能力',
      synonyms: ['多品牌官网', '独立域名白标', '单后台管理多网站', '品牌主题定制'],
      priority: 'high',
      intentHint: '说明单租户可管理无限多品牌站点，各自拥有独立 siteKey、外观、域名白名单与隔离知识库，统一汇入坐席工作台。',
      hitCount: 14,
    },
    {
      siteId: safeSite(SITE_IDS.corp),
      keyword: '企业版与专业版区别',
      category: '价格方案',
      synonyms: ['版本对比', '报价方案', '怎么收费', '套餐区别'],
      priority: 'high',
      intentHint: '清晰对比专业版（最多3站点/标准RAG）与企业版（无限站点/白标/HMAC/AOP/MCP连接器）差异。',
      hitCount: 11,
    },
    {
      siteId: safeSite(SITE_IDS.corp),
      keyword: '预约产品演示',
      category: '转化核心词',
      synonyms: ['联系销售', '架构师对接', '试用申请', '定制方案'],
      priority: 'medium',
      intentHint: '引导说明支持 15 分钟内方案架构师响应，可按团队规模与站点数定制落地评估。',
      hitCount: 7,
    },
    // SaaS 控制台词库
    {
      siteId: safeSite(SITE_IDS.saas),
      keyword: '账单超额计费',
      category: '售后政策',
      synonyms: ['多扣费', '超额调用', '额度减免', '账单异常', '按量超额'],
      priority: 'high',
      intentHint: '说明超额按阶梯单价计费；首次脚本误触发 <=500 元可自助登记核销，>500 元转人工财务审批。',
      hitCount: 16,
    },
    {
      siteId: safeSite(SITE_IDS.saas),
      keyword: '增值税专用发票',
      category: '售后政策',
      synonyms: ['开专票', '申请发票', '电子发票', '发票管理'],
      priority: 'medium',
      intentHint: '明确操作路径：套餐与账单 -> 发票管理，T+1 个工作日开具电子专票发送至预留邮箱。',
      hitCount: 9,
    },
    {
      siteId: safeSite(SITE_IDS.saas),
      keyword: '知识库多站点隔离',
      category: '产品能力',
      synonyms: ['批量导入PDF', '站点权限过滤', '知识源分组', '不串库'],
      priority: 'high',
      intentHint: '强调按站点标签配置生效站点范围，检索层基于 site_id 执行前置过滤，确保多品牌知识库互不串库。',
      hitCount: 12,
    },
    {
      siteId: safeSite(SITE_IDS.saas),
      keyword: '人工接管与交回AI',
      category: '产品能力',
      synonyms: ['转人工', '人机协同', 'Copilot建议', '护栏转接'],
      priority: 'medium',
      intentHint: '说明低置信度或触发金额/情绪护栏时无损携带上下文转人工，坐席随时可一键接管或交回 AI 托管。',
      hitCount: 8,
    },
    // 开发者文档站词库
    {
      siteId: safeSite(SITE_IDS.docs),
      keyword: 'SPA 路由上下文同步',
      category: '技术接入',
      synonyms: ['Next.js接入', 'React单页应用', 'Vue路由监听', 'pushState', 'setContext'],
      priority: 'high',
      intentHint: '说明开启 SPA 路由自动监听后自动追踪 pushState/popstate，并给出 window.OmniDesk.setContext 示例。',
      hitCount: 15,
    },
    {
      siteId: safeSite(SITE_IDS.docs),
      keyword: 'HMAC-SHA256 身份验签',
      category: '技术接入',
      synonyms: ['身份防伪造', '签名计算', 'hmac_secret', '已认证访客'],
      priority: 'high',
      intentHint: '强调须由宿主服务端使用 hmac_secret 对 user.id + ":" + timestamp 计算十六进制摘要，严格校验 5 分钟防重放窗口。',
      hitCount: 13,
    },
    {
      siteId: safeSite(SITE_IDS.docs),
      keyword: 'HTTP 429 限流',
      category: '技术接入',
      synonyms: ['429报错', '请求过于频繁', '滑动窗口频控', '接口限流'],
      priority: 'medium',
      intentHint: '解释默认按 site_id + visitor_id + IP 每分钟 30 次滑动窗口限流，建议客户端指数退避或联系管理员提额。',
      hitCount: 10,
    },
    {
      siteId: safeSite(SITE_IDS.docs),
      keyword: '跨域白名单配置',
      category: '技术接入',
      synonyms: ['CORS配置', 'allowed_domains', 'frame-ancestors', '泛域名'],
      priority: 'medium',
      intentHint: '说明在多站点接入中配置 allowed_domains（支持 *.domain.com 与 localhost），网关自动下发 CORS 与 CSP 头。',
      hitCount: 6,
    },
    // 严选商城词库
    {
      siteId: safeSite(SITE_IDS.shop),
      keyword: '订单物流与教材发货',
      category: '售后政策',
      synonyms: ['纸质教材', '顺丰单号', '物流查询', '发货进度', '电子讲义'],
      priority: 'high',
      intentHint: '说明下单后 24 小时内顺丰发出，可通过订单号自助查运单，同时提示「我的课程 -> 资料下载」领取电子讲义。',
      hitCount: 19,
    },
    {
      siteId: safeSite(SITE_IDS.shop),
      keyword: '七天无理由退款',
      category: '售后政策',
      synonyms: ['课程退款', '退换政策', '退费条件', '退款规则'],
      priority: 'high',
      intentHint: '明确 7 日内、视频观看进度 < 15% 且纸质教材未拆封支持全额极速退款；超期或解锁源码包转班主任核实。',
      hitCount: 14,
    },
    // 全局词库
    {
      siteId: null,
      keyword: 'Hybrid RAG 混合检索',
      category: '产品能力',
      synonyms: ['知识库溯源', '防幻觉护栏', '置信度阈值', '引用来源'],
      priority: 'medium',
      intentHint: '结合关键词 BM25 与语义检索，低于置信度阈值自动触发防幻觉护栏并转接人工。',
      hitCount: 9,
    },
    {
      siteId: null,
      keyword: 'MCP 与外部工具连接器',
      category: '技术接入',
      synonyms: ['AOP业务流程', 'REST连接器', '工具调用', 'CRM同步'],
      priority: 'low',
      intentHint: '支持对接内部订单、账单、CRM 与飞书通知工具，以自然语言流程（AOP）编排安全执行。',
      hitCount: 5,
    },
  ];

  const insertedKwMap = new Map<string, string>();
  for (const kw of seedKeywords) {
    const res = await pool.query(
      `INSERT INTO business_keywords (tenant_id, site_id, keyword, category, synonyms, priority, intent_hint, hit_count, enabled)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
       ON CONFLICT DO NOTHING
       RETURNING id, keyword`,
      [
        DEFAULT_TENANT_ID,
        kw.siteId,
        kw.keyword,
        kw.category,
        kw.synonyms,
        kw.priority,
        kw.intentHint,
        kw.hitCount,
      ],
    );
    if (res.rows[0]) {
      insertedKwMap.set(res.rows[0].keyword, res.rows[0].id);
    }
  }

  // Check valid conversations / KBs before referencing them in seed FAQs
  const convRes = await pool.query(`SELECT id FROM conversations WHERE tenant_id = $1`, [DEFAULT_TENANT_ID]);
  const validConvs = new Set(convRes.rows.map((r) => String(r.id)));
  const kbRes = await pool.query(`SELECT id FROM knowledge_sources WHERE tenant_id = $1`, [DEFAULT_TENANT_ID]);
  const validKbs = new Set(kbRes.rows.map((r) => String(r.id)));

  const starterFaqs = [
    {
      siteId: safeSite(SITE_IDS.docs),
      slug: 'nextjs-spa-route-context-tracking',
      question: 'React / Next.js 单页应用接入客服 Widget 后，切换路由时上下文会自动同步吗？',
      summary:
        '支持自动同步。开启「SPA 路由自动监听」后，Widget SDK 自动监听 History pushState 与 popstate 事件更新页面上下文，也支持通过 window.OmniDesk.setContext 传入自定义业务属性。',
      answerMd: [
        '## 核心结论',
        '',
        '支持自动更新。只需在「多站点接入」中为对应站点开启 **SPA 路由自动监听**，嵌入脚本 `loader.js` 会自动监听浏览器的 `pushState`、`replaceState` 与 `popstate` 事件，将最新 URL、页面标题与停留时长实时同步给 AI 引擎与坐席工作台。',
        '',
        '## 传递自定义业务上下文',
        '',
        '如果您使用 Next.js App Router 或 React Router，并希望在路由切换后补充业务属性（如当前项目 ID、租户套餐），可主动调用以下方法：',
        '',
        '```javascript',
        "window.OmniDesk?.setContext({ pageType: 'project', projectId: 'pj_01' });",
        '```',
        '',
        '## 排障建议',
        '',
        '- 确认站点配置中的 `allowed_domains` 已包含当前测试或线上域名（支持 `*.domain.com` 泛域名）。',
        '- 如需识别已登录用户身份，请配合服务端 **HMAC-SHA256 身份验签** 一并使用。',
      ].join('\n'),
      category: '技术接入',
      keywords: ['SPA 路由上下文同步', 'Next.js接入', 'React单页应用', '跨域白名单配置'],
      keywordIds: [insertedKwMap.get('SPA 路由上下文同步'), insertedKwMap.get('跨域白名单配置')].filter(
        (v): v is string => Boolean(v),
      ),
      audience: 'public',
      status: 'published',
      confidence: 0.95,
      sourceConvIds: validConvs.has(CONV_IDS.c3) ? [CONV_IDS.c3] : [],
      sourceKbIds: validKbs.has(KB_IDS.k5) ? [KB_IDS.k5] : [],
      questionHitCount: 6,
      pageViews: 142,
      helpfulYes: 24,
      helpfulNo: 1,
    },
    {
      siteId: safeSite(SITE_IDS.shop),
      slug: 'order-logistics-textbook-delivery-guide',
      question: '严选课程订单的纸质教材多久发货？如何查询顺丰物流与领取电子讲义？',
      summary:
        '纸质教材在下单后 24 小时内由顺丰速运发出，凭订单号（ORD- 开头）可在页面智能客服实时查询运单进度与预计送达时间，同时支持在「我的课程 -> 资料下载」同步领取电子讲义。',
      answerMd: [
        '## 发货时效与承运方式',
        '',
        '- 严选训练营配套纸质教材会在 **下单后 24 小时内** 安排发出，默认由 **顺丰速运** 配送。',
        '- 若物流状态停滞超过 48 小时，系统可自动创建售后工单并通知专属班主任跟进。',
        '',
        '## 自助查询物流进度',
        '',
        '1. 打开商城右下角在线 AI 客服窗口。',
        '2. 发送您的订单编号（格式如 `ORD-YYYYMMDD`），AI 会自动调用订单物流查询工具返回实时运单号、当前状态与预计送达时间。',
        '',
        '## 提前查阅电子版讲义',
        '',
        '在纸质教材运输途中，您可前往 **「我的课程 -> 资料下载」** 提前查阅并下载电子版讲义，不耽误开课学习。',
      ].join('\n'),
      category: '售后政策',
      keywords: ['订单物流与教材发货', '顺丰单号', '纸质教材', '电子讲义'],
      keywordIds: [insertedKwMap.get('订单物流与教材发货')].filter((v): v is string => Boolean(v)),
      audience: 'public',
      status: 'published',
      confidence: 0.94,
      sourceConvIds: validConvs.has(CONV_IDS.c2) ? [CONV_IDS.c2] : [],
      sourceKbIds: validKbs.has(KB_IDS.k4) ? [KB_IDS.k4] : [],
      questionHitCount: 11,
      pageViews: 268,
      helpfulYes: 41,
      helpfulNo: 2,
    },
    {
      siteId: safeSite(SITE_IDS.corp),
      slug: 'multi-brand-private-deployment-pricing',
      question: '集团有多个独立品牌官网，能否统一后台管理 AI 客服并支持私有化部署？',
      summary:
        '支持。猎看Agent客服系统（AIChat）企业版原生支持单后台管理无限多品牌多站点白标与隔离知识库，同时提供 Docker / Kubernetes 私有化部署交付，按节点授权与年度维保计费。',
      answerMd: [
        '## 多品牌多站点统一管理',
        '',
        '- 同一企业租户下可绑定任意数量的独立域名站点，每个品牌网站拥有独立的 `siteKey`、品牌主题色、欢迎语、域名白名单与前置隔离的知识库范围。',
        '- 所有站点的转人工会话统一汇聚到同一个 **人机协同坐席工作台**，并自动携带来源站点与页面上下文。',
        '',
        '## 私有化部署与模型接入',
        '',
        '- 支持 **Docker Compose** 与 **Kubernetes** 集群交付，全部对话与知识库数据 100% 留存在企业自有基础设施内。',
        '- 原生兼容 OpenAI 接口规范，可无缝对接企业内网大模型网关（DeepSeek / Qwen / vLLM / Ollama 等）。',
        '',
        '## 计费方式',
        '',
        '私有化部署按 **节点授权 + 年度维保** 计费。如需结合站点数量与并发规模获取定制报价，可在官网右下角留言预约方案架构师 15 分钟内一对一评估。',
      ].join('\n'),
      category: '价格方案',
      keywords: ['私有化部署', '多站点白标管理', '企业版与专业版区别', '预约产品演示'],
      keywordIds: [
        insertedKwMap.get('私有化部署'),
        insertedKwMap.get('多站点白标管理'),
        insertedKwMap.get('企业版与专业版区别'),
      ].filter((v): v is string => Boolean(v)),
      audience: 'public',
      status: 'published',
      confidence: 0.92,
      sourceConvIds: validConvs.has(CONV_IDS.c4) ? [CONV_IDS.c4] : [],
      sourceKbIds: validKbs.has(KB_IDS.k1) ? [KB_IDS.k1] : [],
      questionHitCount: 8,
      pageViews: 195,
      helpfulYes: 29,
      helpfulNo: 1,
    },
  ];

  for (const faq of starterFaqs) {
    const html = renderSafeMarkdownToHtml(faq.answerMd);
    const ins = await pool.query(
      `INSERT INTO faq_documents (
         tenant_id, site_id, slug, question, summary, answer_md, answer_html,
         category, keywords, keyword_ids, audience, status, version, confidence,
         source_conversation_ids, source_kb_ids, question_hit_count, page_views,
         helpful_yes, helpful_no, published_at
       )
       VALUES (
         $1, $2, $3, $4, $5, $6, $7,
         $8, $9, $10, $11, $12, 1, $13,
         $14, $15, $16, $17,
         $18, $19, NOW()
       )
       ON CONFLICT (tenant_id, slug) DO NOTHING
       RETURNING id`,
      [
        DEFAULT_TENANT_ID,
        faq.siteId,
        faq.slug,
        faq.question,
        faq.summary,
        faq.answerMd,
        html,
        faq.category,
        faq.keywords,
        faq.keywordIds,
        faq.audience,
        faq.status,
        faq.confidence,
        faq.sourceConvIds,
        faq.sourceKbIds,
        faq.questionHitCount,
        faq.pageViews,
        faq.helpfulYes,
        faq.helpfulNo,
      ],
    );

    if (ins.rows[0]) {
      const faqId = ins.rows[0].id as string;
      const rev = await pool.query(
        `INSERT INTO faq_revisions (
           tenant_id, faq_id, version, action, trigger_source, trigger_conversation_id,
           change_summary, new_question, new_answer_md, status, created_by
         )
         VALUES ($1, $2, 1, 'create', 'conversation', $3, $4, $5, $6, 'applied', 'ai-faq-agent')
         RETURNING id`,
        [
          DEFAULT_TENANT_ID,
          faqId,
          faq.sourceConvIds[0] || null,
          '初始版本：基于历史高价值对话、核心业务关键词与知识库切片自动生成并发布',
          faq.question,
          faq.answerMd,
        ],
      );

      await pool.query(
        `INSERT INTO faq_generation_jobs (
           tenant_id, trigger_type, conversation_id, site_id, analyzed_message_count,
           input_text, extracted_question, matched_keywords, candidate_faqs_json,
           decision, decision_reason, target_faq_id, revision_id, confidence, engine_mode, status
         )
         VALUES ($1, 'batch_scan', $2, $3, 2, $4, $5, $6, '[]'::jsonb, 'create', $7, $8, $9, $10, 'hybrid-rag-deterministic', 'completed')`,
        [
          DEFAULT_TENANT_ID,
          faq.sourceConvIds[0] || null,
          faq.siteId,
          faq.question,
          faq.question,
          faq.keywords,
          '检索现有 FAQ 库未命中相似文档，结合业务核心关键词与权威知识切片自动新增 FAQ 文档与独立页面',
          faqId,
          rev.rows[0]?.id || null,
          faq.confidence,
        ],
      );
    }
  }

  return { seeded: true, message: 'Seeded 16 business keywords and 3 starter published FAQs.' };
}
