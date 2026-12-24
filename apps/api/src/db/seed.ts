import { Pool } from 'pg';
import { DEFAULT_TENANT_ID } from './database.service.js';

const SITE_IDS = {
  corp: '22222222-2222-4222-8222-222222222201',
  saas: '22222222-2222-4222-8222-222222222202',
  docs: '22222222-2222-4222-8222-222222222203',
  shop: '22222222-2222-4222-8222-222222222204',
};

const VISITOR_IDS = {
  v1: '33333333-3333-4333-8333-333333333301',
  v2: '33333333-3333-4333-8333-333333333302',
  v3: '33333333-3333-4333-8333-333333333303',
  v4: '33333333-3333-4333-8333-333333333304',
  v5: '33333333-3333-4333-8333-333333333305',
};

const CONV_IDS = {
  c1: '44444444-4444-4444-8444-444444444401',
  c2: '44444444-4444-4444-8444-444444444402',
  c3: '44444444-4444-4444-8444-444444444403',
  c4: '44444444-4444-4444-8444-444444444404',
  c5: '44444444-4444-4444-8444-444444444405',
};

const CONNECTOR_IDS = {
  cn1: '55555555-5555-4555-8555-555555555501',
  cn2: '55555555-5555-4555-8555-555555555502',
  cn3: '55555555-5555-4555-8555-555555555503',
  cn4: '55555555-5555-4555-8555-555555555504',
  cn5: '55555555-5555-4555-8555-555555555505',
};

const PROC_IDS = {
  p1: '66666666-6666-4666-8666-666666666601',
  p2: '66666666-6666-4666-8666-666666666602',
  p3: '66666666-6666-4666-8666-666666666603',
  p4: '66666666-6666-4666-8666-666666666604',
};

const KB_IDS = {
  k1: '77777777-7777-4777-8777-777777777701',
  k2: '77777777-7777-4777-8777-777777777702',
  k3: '77777777-7777-4777-8777-777777777703',
  k4: '77777777-7777-4777-8777-777777777704',
  k5: '77777777-7777-4777-8777-777777777705',
};

export async function runSeed(existingPool?: Pool) {
  const pool =
    existingPool ||
    new Pool({
      connectionString:
        process.env.DATABASE_URL ||
        'postgresql://omnidesk:omnidesk_dev_pass@127.0.0.1:54388/omnidesk',
    });

  try {
    const check = await pool.query('SELECT COUNT(*)::int AS cnt FROM tenants WHERE id = $1', [
      DEFAULT_TENANT_ID,
    ]);
    if (check.rows[0]?.cnt > 0) {
      return { seeded: false, message: 'Default tenant already exists, skipped seed.' };
    }

    await pool.query(
      `INSERT INTO tenants (id, name, plan, model_policy_json)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [
        DEFAULT_TENANT_ID,
        '猎看Agent客服系统 · AIChat 旗舰工作空间',
        'enterprise',
        JSON.stringify({
          routerModel: 'gemini-2.5-flash / qwen-turbo (Router <300ms)',
          reasonerModel: 'claude-3.7-sonnet / gpt-4.1 (Reasoner)',
          confidenceThreshold: 72,
          refundCapCny: 500,
          supervisorEnabled: true,
        }),
      ],
    );

    const seedSites = [
      {
        id: SITE_IDS.corp,
        siteKey: 'sk_live_corp_9f2a',
        name: '猎看企业官网',
        domains: ['www.liekan.ai', 'liekan.ai', '*.liekan.ai', '127.0.0.1:8788'],
        hmacSecret: 'whsec_corp_7a91e4f02b8d3c',
        theme: {
          shortName: '官网',
          themeColor: '#0F62FE',
          position: 'right',
          brandTitle: '猎看智能顾问',
          welcome: '您好，我是猎看 AI 顾问。可以直接询问产品能力、版本报价或预约演示。',
          quickPrompts: ['企业版与专业版区别？', '支持私有化部署吗？', '预约产品演示'],
          spaTracking: true,
          hmacEnabled: false,
          kbScope: '公开产品与报价库',
          hostStyle: 'corp',
          routes: [
            { path: '/', title: '首页 · 猎看 GEO 智能增长平台' },
            { path: '/pricing', title: '版本与报价 · 猎看' },
            { path: '/cases', title: '客户案例 · 猎看' },
          ],
        },
        proactive: [
          {
            id: 'pr1',
            path: '/pricing',
            dwellSec: 25,
            message: '对比版本有疑问？我可以按您的团队规模帮您测算方案。',
            enabled: true,
          },
          {
            id: 'pr2',
            path: '/cases',
            dwellSec: 40,
            message: '需要同行业的完整落地案例资料包吗？',
            enabled: true,
          },
        ],
      },
      {
        id: SITE_IDS.saas,
        siteKey: 'sk_live_saas_4c8b',
        name: 'SaaS 客户工作台',
        domains: ['app.liekan.ai', 'staging-app.liekan.ai', '127.0.0.1:8788'],
        hmacSecret: 'whsec_saas_3d88c219a0fe71',
        theme: {
          shortName: '控制台',
          themeColor: '#0F62FE',
          position: 'right',
          brandTitle: '工作台专属助手',
          welcome: '已识别您的工作空间身份，支持排查任务状态、查询账单额度或直接提交工单。',
          quickPrompts: ['为什么12月账单多扣了1280元？', '查看本月 Token 消耗', '申请增值税专票'],
          spaTracking: true,
          hmacEnabled: true,
          kbScope: '全量产品手册 + 账务 SOP',
          hostStyle: 'saas',
          routes: [
            { path: '/dashboard', title: '数据总览 · SaaS 控制台' },
            { path: '/billing', title: '套餐与账单 · SaaS 控制台' },
            { path: '/tasks/4092', title: '采集任务详情 #4092' },
          ],
        },
        proactive: [
          {
            id: 'pr3',
            path: '/billing',
            dwellSec: 15,
            message: '查看账单或开票遇到问题？我可以直接帮您核对明细。',
            enabled: true,
          },
        ],
      },
      {
        id: SITE_IDS.docs,
        siteKey: 'sk_live_docs_7e1d',
        name: '开发者文档中心',
        domains: ['docs.liekan.ai', 'localhost:3000', '127.0.0.1:8788'],
        hmacSecret: 'whsec_docs_991a0be4c512f8',
        theme: {
          shortName: '文档站',
          themeColor: '#0E9F6E',
          position: 'right',
          brandTitle: 'API 技术助手',
          welcome: '欢迎查阅开发者文档，支持粘贴报错码、查询 Webhook 验签或生成 SDK 调用代码。',
          quickPrompts: ['HMAC 验签如何计算？', '错误码 429 限流说明', 'React 接入 SPA 路由监听'],
          spaTracking: true,
          hmacEnabled: false,
          kbScope: 'API 文档 + SDK 指南',
          hostStyle: 'docs',
          routes: [
            { path: '/sdk/quickstart', title: 'Widget SDK 快速接入' },
            { path: '/api/hmac', title: 'HMAC-SHA256 身份验签' },
            { path: '/api/errors', title: '错误码与限流规范' },
          ],
        },
        proactive: [
          {
            id: 'pr4',
            path: '/api/errors',
            dwellSec: 20,
            message: '遇到接口报错？直接粘贴 Request ID 或错误码即可定位原因。',
            enabled: true,
          },
        ],
      },
      {
        id: SITE_IDS.shop,
        siteKey: 'sk_live_shop_2b5f',
        name: '严选课程商城',
        domains: ['shop.haoke.cn', 'm.haoke.cn', '127.0.0.1:8788'],
        hmacSecret: 'whsec_shop_5c11f9a82e0b44',
        theme: {
          shortName: '商城',
          themeColor: '#EA580C',
          position: 'right',
          brandTitle: '课程顾问小助手',
          welcome: '您好！我可以帮您查询订单物流、课程有效期、退换政策或转接专属班主任。',
          quickPrompts: ['查询订单 ORD-20261204', '七天无理由退款规则', '转人工班主任'],
          spaTracking: true,
          hmacEnabled: true,
          kbScope: '课程商品库 + 订单售后 SOP',
          hostStyle: 'shop',
          routes: [
            { path: '/course/geo-pro', title: 'GEO 实战训练营 · 商品页' },
            { path: '/orders', title: '我的订单 · 严选商城' },
            { path: '/checkout', title: '确认订单 · 收银台' },
          ],
        },
        proactive: [
          {
            id: 'pr5',
            path: '/checkout',
            dwellSec: 30,
            message: '结算遇到优惠券或支付疑问？随时告诉我。',
            enabled: true,
          },
        ],
      },
    ];

    for (const s of seedSites) {
      await pool.query(
        `INSERT INTO sites (id, tenant_id, site_key, name, allowed_domains, hmac_secret_enc, theme_json, proactive_rules_json, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, 'active')`,
        [
          s.id,
          DEFAULT_TENANT_ID,
          s.siteKey,
          s.name,
          s.domains,
          s.hmacSecret,
          JSON.stringify(s.theme),
          JSON.stringify(s.proactive),
        ],
      );
    }

    const seedVisitors = [
      {
        id: VISITOR_IDS.v1,
        siteId: SITE_IDS.saas,
        ext: 'usr_xinglan_01',
        hmac: true,
        name: '林致远',
        email: 'lin.zy@xinglan.io',
        attrs: { plan: '企业版 · 32 席位', dwellTime: '04分18秒' },
        url: 'https://app.liekan.ai/billing',
      },
      {
        id: VISITOR_IDS.v2,
        siteId: SITE_IDS.shop,
        ext: 'stu_zhou_882',
        hmac: true,
        name: '周婉清',
        email: 'zhou.wq@haoke-demo.example',
        attrs: { plan: 'VIP 学员', dwellTime: '02分05秒' },
        url: 'https://shop.haoke.cn/orders',
      },
      {
        id: VISITOR_IDS.v3,
        siteId: SITE_IDS.docs,
        ext: null,
        hmac: false,
        name: '访客 #8492 (上海)',
        email: '未登录访客',
        attrs: { plan: '匿名开发者', dwellTime: '06分41秒' },
        url: 'https://docs.liekan.ai/api/hmac',
      },
      {
        id: VISITOR_IDS.v4,
        siteId: SITE_IDS.corp,
        ext: null,
        hmac: false,
        name: '沈明哲',
        email: 'shen@hengshida.example',
        attrs: { plan: '潜客 · 官网留资', dwellTime: '05分12秒' },
        url: 'https://www.liekan.ai/pricing',
      },
      {
        id: VISITOR_IDS.v5,
        siteId: SITE_IDS.saas,
        ext: 'usr_yuntu_09',
        hmac: true,
        name: '赵子涵',
        email: 'zhao@yuntu.ai',
        attrs: { plan: '专业版 · 8 席位', dwellTime: '01分30秒' },
        url: 'https://app.liekan.ai/tasks/4092',
      },
    ];

    for (const v of seedVisitors) {
      await pool.query(
        `INSERT INTO visitors (id, tenant_id, site_id, external_user_id, hmac_verified, name, email, attributes_json, last_page_url)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
        [
          v.id,
          DEFAULT_TENANT_ID,
          v.siteId,
          v.ext,
          v.hmac,
          v.name,
          v.email,
          JSON.stringify(v.attrs),
          v.url,
        ],
      );
    }

    const seedConvs = [
      {
        id: CONV_IDS.c1,
        siteId: SITE_IDS.saas,
        visitorId: VISITOR_IDS.v1,
        status: 'handoff_pending',
        assignee: null,
        conf: 0.58,
        sentiment: '焦虑',
        summary:
          '客户核对 12 月账单发现多出 1,280 元超额调用费，要求核查 API Key 明细并申请部分减免（超出 AI 500 元自动审批上限，触发强制转人工）。',
        resolvedBy: null,
        messages: [
          {
            sender: 'visitor',
            content: '为什么我们 12 月账单突然多扣了 1,280 元？平时套餐都够用的。',
            citations: [],
            tools: [],
            conf: null,
          },
          {
            sender: 'ai',
            content:
              '已为您查询工作空间「星澜科技」12 月账单明细：超出部分为 1,280 元，主要集中在 12 月 2 日 14:00-16:00，由密钥 sk_test_88a1 发起 42,600 次接口请求触发按量超额计费。',
            citations: [{ title: '《SaaS 账单计费与超额核算 SOP》', score: 0.93 }],
            tools: [
              {
                name: 'billing_get_overage_detail',
                args: "workspace_id='ws_xinglan_01', month='2026-12'",
                result: "overage_cny=1280, peak_date='2026-12-02', key='sk_test_88a1', calls=42600",
                status: 'ok',
              },
            ],
            conf: 0.91,
          },
          {
            sender: 'visitor',
            content: '那是新同事写循环测试忘记加限流了，能不能帮我们把这笔超额费用减免或者退回账户余额？',
            citations: [],
            tools: [],
            conf: null,
          },
          {
            sender: 'system',
            content: '命中护栏规则「账单减免金额 > 500 元需人工审批」· 已携带上下文转入人工待接管队列',
            citations: [],
            tools: [],
            conf: null,
          },
        ],
      },
      {
        id: CONV_IDS.c2,
        siteId: SITE_IDS.shop,
        visitorId: VISITOR_IDS.v2,
        status: 'ai_active',
        assignee: null,
        conf: 0.95,
        sentiment: '平和',
        summary:
          'VIP 学员查询订单 ORD-20261204 配套纸质教材物流进度，AI 已调用订单连接器返回顺丰单号并解答电子版领取路径。',
        resolvedBy: 'ai',
        messages: [
          {
            sender: 'visitor',
            content: '帮我查一下订单 ORD-20261204 的纸质教材发货了吗？',
            citations: [],
            tools: [],
            conf: null,
          },
          {
            sender: 'ai',
            content:
              '订单 ORD-20261204 配套教材已发出，目前状态为「运输中」：\n• 承运商：顺丰速运\n• 运单号：SF1029485712\n• 预计送达：明日 14:00 前\n\n同时您现在就可以在「我的课程 -> 资料下载」中先行查阅电子版讲义。',
            citations: [{ title: '《严选课程发货、签收与七天退款规则》', score: 0.92 }],
            tools: [
              {
                name: 'order_query_logistics',
                args: "order_id='ORD-20261204'",
                result: "status='运输中', carrier='顺丰速运', tracking='SF1029485712', eta='明日 14:00前'",
                status: 'ok',
              },
            ],
            conf: 0.95,
          },
        ],
      },
      {
        id: CONV_IDS.c3,
        siteId: SITE_IDS.docs,
        visitorId: VISITOR_IDS.v3,
        status: 'ai_active',
        assignee: null,
        conf: 0.93,
        sentiment: '正向',
        summary: '开发者咨询 React / Next.js 单页应用接入客服 Widget 时如何同步路由变化与计算 HMAC 签名。',
        resolvedBy: 'ai',
        messages: [
          {
            sender: 'visitor',
            content: '我们前端是 Next.js App Router，接入你们的 Widget 后切路由时上下文会自动更新吗？',
            citations: [],
            tools: [],
            conf: null,
          },
          {
            sender: 'ai',
            content:
              "支持自动更新。在站点配置开启「SPA 路由自动监听」后，loader.js 会自动监听 History pushState 与 popstate 事件并同步最新 URL 与标题。\n\n若需额外传递业务属性（如当前项目 ID），可在路由切换后调用：\nwindow.OmniDesk?.setContext({ pageType: 'project', projectId: 'pj_01' });",
            citations: [{ title: '《Widget SDK 跨域白名单与 SPA 路由指南》', score: 0.96 }],
            tools: [],
            conf: 0.93,
          },
        ],
      },
      {
        id: CONV_IDS.c4,
        siteId: SITE_IDS.corp,
        visitorId: VISITOR_IDS.v4,
        status: 'handoff_pending',
        assignee: null,
        conf: 0.82,
        sentiment: '高意向',
        summary: '来自官网报价页的企业客户（约 120 人团队），询问私有化部署及多品牌独立域名白标报价，已留下手机号请求商务对接。',
        resolvedBy: null,
        messages: [
          {
            sender: 'visitor',
            content: '我们集团旗下有 6 个不同品牌的独立官网，需要统一用一个后台管理 AI 客服，同时要求私有化部署，怎么收费？',
            citations: [],
            tools: [],
            conf: null,
          },
          {
            sender: 'ai',
            content:
              '猎看Agent客服系统（AIChat）原生支持单后台管理多品牌多站点：6 个品牌官网可分别配置独立白标外观、独立域名白名单与隔离知识库，同时汇总到统一坐席工作台。\n\n私有化部署按节点授权与年度维保计费，支持 Docker / Kubernetes 交付并对接贵司内部模型网关。方便留一下您的称呼与联系方式吗？我立即为您转接企业方案顾问。',
            citations: [{ title: '《猎看产品版本与企业私有化报价白皮书》', score: 0.94 }],
            tools: [],
            conf: 0.89,
          },
          {
            sender: 'visitor',
            content: '我姓沈，手机号 138-0013-8820，今天上午方便电话。',
            citations: [],
            tools: [],
            conf: null,
          },
          {
            sender: 'system',
            content: '识别到高意向商机线索 · 已自动同步 CRM 并推送至商务坐席队列',
            citations: [],
            tools: [],
            conf: null,
          },
        ],
      },
      {
        id: CONV_IDS.c5,
        siteId: SITE_IDS.saas,
        visitorId: VISITOR_IDS.v5,
        status: 'human_active',
        assignee: '陈默 · 客服主管',
        conf: 0.74,
        sentiment: '平和',
        summary: '客户咨询批量导入 200 篇 PDF 文档的最佳目录组织方式，当前由值班坐席陈默跟进。',
        resolvedBy: null,
        messages: [
          {
            sender: 'visitor',
            content: '我们有 200 份产品 PDF，想分给不同子网站使用，建议怎么上传？',
            citations: [],
            tools: [],
            conf: null,
          },
          {
            sender: 'agent',
            content:
              '赵老师您好，我是值班顾问陈默。建议按品牌站点建立对应知识源标签，在导入时勾选「生效站点范围」，检索层会自动按 site_id 做前置权限过滤，互不串库。',
            citations: [],
            tools: [],
            conf: null,
          },
        ],
      },
    ];

    for (const c of seedConvs) {
      await pool.query(
        `INSERT INTO conversations (id, tenant_id, site_id, visitor_id, status, assignee_agent_id, ai_confidence_avg, sentiment, summary, resolved_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          c.id,
          DEFAULT_TENANT_ID,
          c.siteId,
          c.visitorId,
          c.status,
          c.assignee,
          c.conf,
          c.sentiment,
          c.summary,
          c.resolvedBy,
        ],
      );

      for (let i = 0; i < c.messages.length; i++) {
        const m = c.messages[i];
        await pool.query(
          `INSERT INTO messages (conversation_id, sender_type, content, citations_json, tool_calls_json, confidence, created_at)
           VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, NOW() - ($7::int * INTERVAL '2 minutes'))`,
          [
            c.id,
            m.sender,
            m.content,
            JSON.stringify(m.citations),
            JSON.stringify(m.tools),
            m.conf,
            (c.messages.length - i) * 2,
          ],
        );
      }
    }

    const seedConnectors = [
      {
        id: CONNECTOR_IDS.cn1,
        type: 'rest',
        name: 'billing_get_overage_detail',
        endpoint: 'https://internal.liekan.ai/v2/billing/overage',
        auth: 'Bearer + mTLS',
        schema: { latencyMs: 84, callsToday: 128, health: 'healthy', description: '查询工作空间月度超额计费明细与峰值 API Key' },
      },
      {
        id: CONNECTOR_IDS.cn2,
        type: 'mcp',
        name: 'order_query_logistics',
        endpoint: 'mcp://orders.haoke.internal/logistics',
        auth: 'MCP Token',
        schema: { latencyMs: 112, callsToday: 264, health: 'healthy', description: '查询课程教材订单物流承运商、单号与预计送达时间' },
      },
      {
        id: CONNECTOR_IDS.cn3,
        type: 'rest',
        name: 'crm_push_lead',
        endpoint: 'https://crm.liekan.ai/api/leads/intake',
        auth: 'HMAC-SHA256',
        schema: { latencyMs: 95, callsToday: 47, health: 'healthy', description: '官网高意向留资商机自动同步 CRM 客户库' },
      },
      {
        id: CONNECTOR_IDS.cn4,
        type: 'mcp',
        name: 'feishu_notify_sales',
        endpoint: 'mcp://feishu.internal/card-bot',
        auth: 'App Token',
        schema: { latencyMs: 140, callsToday: 31, health: 'healthy', description: '推送交互卡片至飞书销售/值班支持群' },
      },
      {
        id: CONNECTOR_IDS.cn5,
        type: 'rest',
        name: 'gateway_trace_lookup',
        endpoint: 'https://obs.liekan.ai/v1/traces/safe',
        auth: 'API Key',
        schema: { latencyMs: 210, callsToday: 89, health: 'degraded', description: '根据 Request-ID 查询脱敏后的网关报错链路日志' },
      },
    ];

    for (const cn of seedConnectors) {
      await pool.query(
        `INSERT INTO connectors (id, tenant_id, type, name, endpoint, auth_config_enc, schema_json, timeout_ms, enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 10000, TRUE)`,
        [cn.id, DEFAULT_TENANT_ID, cn.type, cn.name, cn.endpoint, cn.auth, JSON.stringify(cn.schema)],
      );
    }

    const seedProcedures = [
      {
        id: PROC_IDS.p1,
        name: '账单异常核查与额度减免',
        siteIds: [SITE_IDS.saas],
        requireAuth: true,
        trigger: '当已认证客户询问账单扣费异常、超额调用或申请减免退款时触发',
        steps:
          '1. 校验用户 HMAC 认证状态；未认证时引导刷新登录态。\n2. 调用 billing_get_overage_detail 获取超额峰值日期与对应 API Key。\n3. 向用户清晰展示日期、调用次数与计费规则出处。\n4. 若用户申请减免且金额 > 500 元，立即输出转人工摘要并切换至待接管队列。',
        toolIds: [CONNECTOR_IDS.cn1],
        guardrails: {
          summary: '减免金额 <= 500 元可自动受理；超出 500 元强制挂起并转人工审批',
          hitCount: 84,
          toolNames: ['billing_get_overage_detail', 'ticket_create_finance'],
        },
      },
      {
        id: PROC_IDS.p2,
        name: '订单物流查询与售后引导',
        siteIds: [SITE_IDS.shop],
        requireAuth: true,
        trigger: '当学员查询订单状态、物流单号、纸质教材进度或退换政策时触发',
        steps:
          '1. 从上下文或对话中提取订单号（ORD- 开头）。\n2. 调用 order_query_logistics 获取实时物流节点与预计送达时间。\n3. 同步提示电子讲义获取路径；若物流异常停滞超 48 小时，自动创建售后工单。',
        toolIds: [CONNECTOR_IDS.cn2],
        guardrails: {
          summary: '禁止口头承诺超出 7 天无理由期限的退款，需核对开课观看进度',
          hitCount: 162,
          toolNames: ['order_query_logistics'],
        },
      },
      {
        id: PROC_IDS.p3,
        name: '官网高意向留资与预约演示',
        siteIds: [SITE_IDS.corp],
        requireAuth: false,
        trigger: '当访客询问私有化部署、定制报价、多站点企业版或明确要求联系销售时触发',
        steps:
          '1. 结合《企业版与私有化方案》直接回答核心架构与计费维度。\n2. 友好询问客户称呼、手机号及预计接入站点数量。\n3. 获取信息后调用 crm_push_lead 建档，并触发人工商务接管。',
        toolIds: [CONNECTOR_IDS.cn3, CONNECTOR_IDS.cn4],
        guardrails: {
          summary: '收集联系方式后必须同步飞书商机群，并在 15 分钟内分配人工商务',
          hitCount: 97,
          toolNames: ['crm_push_lead', 'feishu_notify_sales'],
        },
      },
      {
        id: PROC_IDS.p4,
        name: 'API 报错码诊断与排障',
        siteIds: [SITE_IDS.docs, SITE_IDS.saas],
        requireAuth: false,
        trigger: '当开发者粘贴 HTTP 状态码（401/403/429/500）、HMAC 验签失败或 SDK 跨域报错时触发',
        steps:
          '1. 识别错误码类型，检索《API 错误码规范》给出直接排查步骤。\n2. 若包含 Request-ID，调用 gateway_trace_lookup 查询脱敏网关日志。\n3. 提供对应语言（Node.js / Python）的可运行最小代码示例。',
        toolIds: [CONNECTOR_IDS.cn5],
        guardrails: {
          summary: '严禁在回复中输出完整密钥或未脱敏的内部服务地址',
          hitCount: 215,
          toolNames: ['gateway_trace_lookup'],
        },
      },
    ];

    for (const p of seedProcedures) {
      await pool.query(
        `INSERT INTO procedures (id, tenant_id, name, site_ids, require_auth, trigger_desc, steps_md, tool_ids, guardrails_json, enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, TRUE)`,
        [
          p.id,
          DEFAULT_TENANT_ID,
          p.name,
          p.siteIds,
          p.requireAuth,
          p.trigger,
          p.steps,
          p.toolIds,
          JSON.stringify(p.guardrails),
        ],
      );
    }

    const seedKnowledge = [
      {
        id: KB_IDS.k1,
        type: 'file',
        title: '猎看产品版本与企业私有化报价白皮书',
        url: 's3://omnidesk-assets/docs/enterprise-pricing-whitepaper.pdf',
        siteIds: [SITE_IDS.corp, SITE_IDS.saas],
        audience: 'public',
        status: 'synced',
        chunks: [
          '猎看Agent客服系统（AIChat）企业版与专业版核心区别：专业版面向单品牌最多 3 个站点、支持标准 Hybrid RAG 与人工接管；企业版支持无限多品牌多站点白标管理、独立域名白名单、HMAC-SHA256 身份防伪造、AOP 业务流程与 MCP 外部工具连接器。',
          '私有化部署方案支持 Docker Compose 与 Kubernetes 集群交付，支持对接客户内网大模型网关（OpenAI 兼容 / DeepSeek / Qwen / vLLM / Ollama），按节点授权与年度维保计费，数据 100% 留存企业自有基础设施。',
          '单租户支持绑定任意数量独立域名站点。各站点通过独立 siteKey 拉取品牌主色、气泡位置、主动触发规则与域名白名单，并在检索层按 site_id 执行强隔离过滤。',
        ],
      },
      {
        id: KB_IDS.k2,
        type: 'sitemap',
        title: 'https://docs.liekan.ai/sitemap.xml',
        url: 'https://docs.liekan.ai/sitemap.xml',
        siteIds: [SITE_IDS.docs, SITE_IDS.saas],
        audience: 'public',
        status: 'synced',
        chunks: [
          'HMAC-SHA256 身份验签规范：宿主服务端使用站点密钥 hmac_secret 计算 HMAC-SHA256(user.id + ":" + timestamp) 的十六进制摘要，并在前端通过 window.OmniDeskSettings.user 传入。服务端强制校验 5 分钟防重放窗口。',
          'HTTP 429 限流错误码说明：系统基于 Redis 对 site_id + visitor_id + IP 执行滑动窗口频控，默认单访客每分钟上限 30 次对话请求。遇到 429 时请指数退避重试或联系管理员调高站点配额。',
        ],
      },
      {
        id: KB_IDS.k3,
        type: 'api',
        title: 'SaaS 账单计费、超额核算与开票 SOP',
        url: 'feishu://wiki/billing-sop-2026',
        siteIds: [SITE_IDS.saas],
        audience: 'authenticated',
        status: 'synced',
        chunks: [
          '企业版套餐包含月度基础额度；单月超额调用按阶梯单价自动计费。如因测试脚本误循环导致首次超额，金额在 500 元以内由 AI 受理登记，超出 500 元需转人工财务审核并出具减免审批单。',
          '增值税专用发票申请路径：在 SaaS 控制台进入「套餐与账单 -> 发票管理」，填写抬头、税号与开户行信息，系统 T+1 个工作日内开具电子专票并推送至预留邮箱。',
        ],
      },
      {
        id: KB_IDS.k4,
        type: 'faq',
        title: '严选课程发货、签收与七天退款规则',
        url: 'faq://haoke/orders-refund',
        siteIds: [SITE_IDS.shop],
        audience: 'public',
        status: 'synced',
        chunks: [
          '严选训练营纸质教材在下单后 24 小时内由顺丰速运发出，学员可通过订单号（ORD- 开头）在右下角智能客服中实时查询运单进度与预计送达时间，电子讲义可在「我的课程 -> 资料下载」同步领取。',
          '七天无理由退款规则：购课后 7 日内且视频课程观看进度低于 15%、配套纸质教材未拆封的情况下，支持全额极速退款；超过 7 天或已深度解锁实战源码包的订单需转接专属班主任核实处理。',
        ],
      },
      {
        id: KB_IDS.k5,
        type: 'file',
        title: 'Widget SDK 跨域白名单与 SPA 路由指南',
        url: 's3://omnidesk-assets/docs/widget-sdk-spa-guide.md',
        siteIds: [SITE_IDS.docs],
        audience: 'public',
        status: 'synced',
        chunks: [
          'loader.js 默认开启 History API 劫持监听，自动追踪 React / Vue / Next.js 的 pushState、replaceState 与 popstate 路由变更，并将最新 URL、页面标题及停留时长通过 postMessage 同步至对话引擎。',
          '跨域白名单配置指南：在「多站点接入」为站点配置 allowed_domains（支持 *.domain.com 泛域名与 localhost 调试地址），网关会自动返回对应的 CORS 与 Content-Security-Policy frame-ancestors 响应头。',
        ],
      },
    ];

    for (const kb of seedKnowledge) {
      await pool.query(
        `INSERT INTO knowledge_sources (id, tenant_id, type, title, source_url, site_ids, audience, sync_status, chunk_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          kb.id,
          DEFAULT_TENANT_ID,
          kb.type,
          kb.title,
          kb.url,
          kb.siteIds,
          kb.audience,
          kb.status,
          kb.chunks.length,
        ],
      );

      for (let i = 0; i < kb.chunks.length; i++) {
        await pool.query(
          `INSERT INTO knowledge_chunks (tenant_id, source_id, site_ids, audience, content, metadata_json)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
          [
            DEFAULT_TENANT_ID,
            kb.id,
            kb.siteIds,
            kb.audience,
            kb.chunks[i],
            JSON.stringify({ chunkIndex: i + 1, sourceTitle: kb.title }),
          ],
        );
      }
    }

    await pool.query(
      `INSERT INTO qa_evaluations (tenant_id, conversation_id, accuracy_score, tone_score, resolved, knowledge_gap_topic)
       VALUES
       ($1, $2, 95.0, 96.5, TRUE, NULL),
       ($1, $3, 93.0, 94.0, TRUE, NULL),
       ($1, $4, 88.5, 91.0, FALSE, '大额超额账单自助减免审批流')`,
      [DEFAULT_TENANT_ID, CONV_IDS.c2, CONV_IDS.c3, CONV_IDS.c1],
    );

    return { seeded: true, message: 'Seeded AIChat (猎看Agent客服系统) default dataset successfully.' };
  } finally {
    if (!existingPool) {
      await pool.end();
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runSeed()
    .then((res) => {
      console.log(res.message);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
