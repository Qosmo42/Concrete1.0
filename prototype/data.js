/* 猎看Agent客服系统 (AIChat) Interactive Prototype Dataset */

window.OMNIDESK_DATA = {
  metrics: {
    aiResolutionRate: { value: "78.4%", delta: "+4.2%", tone: "green", note: "较上周 74.2%" },
    todaySessions: { value: "1,428", delta: "+186", tone: "blue", note: "覆盖 4 个在线站点" },
    avgFirstResponse: { value: "1.2s", delta: "-0.3s", tone: "green", note: "TTFT 95分位 2.1s" },
    handoffRate: { value: "14.2%", delta: "-2.1%", tone: "amber", note: "2 条会话待人工接管" }
  },

  trends: {
    "7d": {
      labels: ["11/29", "11/30", "12/01", "12/02", "12/03", "12/04", "12/05"],
      aiSolved: [820, 890, 945, 980, 1040, 1095, 1120],
      humanHandoff: [210, 198, 190, 176, 172, 168, 156]
    },
    "30d": {
      labels: ["第1周", "第2周", "第3周", "第4周"],
      aiSolved: [5240, 5890, 6510, 7280],
      humanHandoff: [1480, 1340, 1210, 1080]
    }
  },

  sites: [
    {
      id: "site_corp",
      name: "猎看企业官网",
      shortName: "官网",
      domain: "www.liekan.ai",
      siteKey: "sk_live_corp_9f2a",
      status: "online",
      themeColor: "#0F62FE",
      position: "right",
      brandTitle: "猎看智能顾问",
      welcome: "您好，我是猎看 AI 顾问。可以直接询问产品能力、版本报价或预约演示。",
      quickPrompts: ["企业版与专业版区别？", "支持私有化部署吗？", "预约产品演示"],
      allowedDomains: ["www.liekan.ai", "liekan.ai", "*.liekan.ai"],
      hmacEnabled: false,
      hmacSecret: "whsec_corp_7a91e4f02b8d3c",
      spaTracking: true,
      kbScope: "公开产品与报价库",
      aiRate: 84.6,
      todayCount: 512,
      hostStyle: "corp",
      routes: [
        { path: "/", title: "首页 · 猎看 GEO 智能增长平台" },
        { path: "/pricing", title: "版本与报价 · 猎看" },
        { path: "/cases", title: "客户案例 · 猎看" }
      ],
      proactiveRules: [
        { id: "pr1", path: "/pricing", dwellSec: 25, message: "对比版本有疑问？我可以按您的团队规模帮您测算方案。", enabled: true },
        { id: "pr2", path: "/cases", dwellSec: 40, message: "需要同行业的完整落地案例资料包吗？", enabled: true }
      ]
    },
    {
      id: "site_saas",
      name: "SaaS 客户工作台",
      shortName: "控制台",
      domain: "app.liekan.ai",
      siteKey: "sk_live_saas_4c8b",
      status: "online",
      themeColor: "#0F62FE",
      position: "right",
      brandTitle: "工作台专属助手",
      welcome: "已识别您的工作空间身份，支持排查任务状态、查询账单额度或直接提交工单。",
      quickPrompts: ["为什么采集任务排队中？", "查看本月 Token 消耗", "申请增值税专票"],
      allowedDomains: ["app.liekan.ai", "staging-app.liekan.ai"],
      hmacEnabled: true,
      hmacSecret: "whsec_saas_3d88c219a0fe71",
      spaTracking: true,
      kbScope: "全量产品手册 + 账务 SOP",
      aiRate: 76.2,
      todayCount: 438,
      hostStyle: "saas",
      routes: [
        { path: "/dashboard", title: "数据总览 · SaaS 控制台" },
        { path: "/billing", title: "套餐与账单 · SaaS 控制台" },
        { path: "/tasks/4092", title: "采集任务详情 #4092" }
      ],
      proactiveRules: [
        { id: "pr3", path: "/billing", dwellSec: 15, message: "查看账单或开票遇到问题？我可以直接帮您核对明细。", enabled: true }
      ]
    },
    {
      id: "site_docs",
      name: "开发者文档中心",
      shortName: "文档站",
      domain: "docs.liekan.ai",
      siteKey: "sk_live_docs_7e1d",
      status: "online",
      themeColor: "#0E9F6E",
      position: "right",
      brandTitle: "API 技术助手",
      welcome: "欢迎查阅开发者文档，支持粘贴报错码、查询 Webhook 验签或生成 SDK 调用代码。",
      quickPrompts: ["HMAC 验签如何计算？", "错误码 429 限流说明", "React 接入 SPA 路由监听"],
      allowedDomains: ["docs.liekan.ai", "localhost:3000"],
      hmacEnabled: false,
      hmacSecret: "whsec_docs_991a0be4c512f8",
      spaTracking: true,
      kbScope: "API 文档 + SDK 指南",
      aiRate: 88.1,
      todayCount: 284,
      hostStyle: "docs",
      routes: [
        { path: "/sdk/quickstart", title: "Widget SDK 快速接入" },
        { path: "/api/hmac", title: "HMAC-SHA256 身份验签" },
        { path: "/api/errors", title: "错误码与限流规范" }
      ],
      proactiveRules: [
        { id: "pr4", path: "/api/errors", dwellSec: 20, message: "遇到接口报错？直接粘贴 Request ID 或错误码即可定位原因。", enabled: true }
      ]
    },
    {
      id: "site_shop",
      name: "严选课程商城",
      shortName: "商城",
      domain: "shop.haoke.cn",
      siteKey: "sk_live_shop_2b5f",
      status: "online",
      themeColor: "#EA580C",
      position: "right",
      brandTitle: "课程顾问小助手",
      welcome: "您好！我可以帮您查询订单物流、课程有效期、退换政策或转接专属班主任。",
      quickPrompts: ["查询订单 ORD-20261204", "七天无理由退款规则", "转人工班主任"],
      allowedDomains: ["shop.haoke.cn", "m.haoke.cn"],
      hmacEnabled: true,
      hmacSecret: "whsec_shop_5c11f9a82e0b44",
      spaTracking: true,
      kbScope: "课程商品库 + 订单售后 SOP",
      aiRate: 64.9,
      todayCount: 194,
      hostStyle: "shop",
      routes: [
        { path: "/course/geo-pro", title: "GEO 实战训练营 · 商品页" },
        { path: "/orders", title: "我的订单 · 严选商城" },
        { path: "/checkout", title: "确认订单 · 收银台" }
      ],
      proactiveRules: [
        { id: "pr5", path: "/checkout", dwellSec: 30, message: "结算遇到优惠券或支付疑问？随时告诉我。", enabled: true }
      ]
    }
  ],

  conversations: [
    {
      id: "conv_101",
      siteId: "site_saas",
      visitorName: "林致远",
      visitorEmail: "lin.zy@xinglan.io",
      hmacVerified: true,
      plan: "企业版 · 32 席位",
      currentUrl: "https://app.liekan.ai/billing",
      dwellTime: "04分18秒",
      status: "handoff_pending",
      sentiment: "焦虑",
      confidence: 0.58,
      updatedAt: "刚刚",
      summary: "客户核对 12 月账单发现多出 1,280 元超额调用费，要求核查 API Key 明细并申请部分减免（超出 AI 500 元自动审批上限，触发强制转人工）。",
      copilotSuggestion: "林总您好，已核实您工作空间 12 月 2 日因测试脚本高频调用产生了 1,280 元超额计费。针对首次误触发情况，我可以为您提交一次性 50% 额度抵扣申请，预计今天 18:00 前完成审核，请问确认为您发起吗？",
      messages: [
        {
          id: "m1",
          sender: "visitor",
          time: "09:28",
          text: "为什么我们 12 月账单突然多扣了 1,280 元？平时套餐都够用的。"
        },
        {
          id: "m2",
          sender: "ai",
          time: "09:28",
          confidence: 0.91,
          toolCall: {
            name: "billing_get_overage_detail",
            args: "workspace_id='ws_xinglan_01', month='2026-12'",
            result: "overage_cny=1280, peak_date='2026-12-02', key='sk_test_88a1', calls=42600"
          },
          text: "已为您查询工作空间「星澜科技」12 月账单明细：超出部分为 1,280 元，主要集中在 12 月 2 日 14:00-16:00，由密钥 sk_test_88a1 发起 42,600 次接口请求触发按量超额计费。",
          citations: ["《企业版按量超额计费说明》"]
        },
        {
          id: "m3",
          sender: "visitor",
          time: "09:30",
          text: "那是新同事写循环测试忘记加限流了，能不能帮我们把这笔超额费用减免或者退回账户余额？"
        },
        {
          id: "m4",
          sender: "system",
          text: "命中护栏规则「账单减免金额 > 500 元需人工审批」· 已携带上下文转入人工待接管队列"
        }
      ]
    },
    {
      id: "conv_102",
      siteId: "site_shop",
      visitorName: "周婉清",
      visitorEmail: "zhou.wq@haoke-demo.example",
      hmacVerified: true,
      plan: "VIP 学员",
      currentUrl: "https://shop.haoke.cn/orders",
      dwellTime: "02分05秒",
      status: "ai_active",
      sentiment: "平和",
      confidence: 0.95,
      updatedAt: "2分钟前",
      summary: "VIP 学员查询订单 ORD-20261204 配套纸质教材物流进度，AI 已调用订单连接器返回顺丰单号并解答电子版领取路径。",
      copilotSuggestion: "教材签收后扫描封底二维码即可解锁配套实战模板包，如有破损随时联系我们补发。",
      messages: [
        {
          id: "m21",
          sender: "visitor",
          time: "09:31",
          text: "帮我查一下订单 ORD-20261204 的纸质教材发货了吗？"
        },
        {
          id: "m22",
          sender: "ai",
          time: "09:31",
          confidence: 0.95,
          toolCall: {
            name: "order_query_logistics",
            args: "order_id='ORD-20261204'",
            result: "status='运输中', carrier='顺丰速运', tracking='SF1029485712', eta='明日 14:00前'"
          },
          text: "订单 ORD-20261204 配套教材已发出，目前状态为「运输中」：\n• 承运商：顺丰速运\n• 运单号：SF1029485712\n• 预计送达：明日 14:00 前\n\n同时您现在就可以在「我的课程 -> 资料下载」中先行查阅电子版讲义。",
          citations: ["《课程教材发货与签收指南》"]
        }
      ]
    },
    {
      id: "conv_103",
      siteId: "site_docs",
      visitorName: "访客 #8492 (上海)",
      visitorEmail: "未登录访客",
      hmacVerified: false,
      plan: "匿名开发者",
      currentUrl: "https://docs.liekan.ai/api/hmac",
      dwellTime: "06分41秒",
      status: "ai_active",
      sentiment: "正向",
      confidence: 0.93,
      updatedAt: "5分钟前",
      summary: "开发者咨询 React 单页应用接入客服 Widget 时如何同步路由变化与计算 HMAC 签名。",
      copilotSuggestion: "如需排查具体报错，可以让对方提供浏览器控制台 Network 中 bootstrap 接口的 Trace-ID。",
      messages: [
        {
          id: "m31",
          sender: "visitor",
          time: "09:24",
          text: "我们前端是 Next.js App Router，接入你们的 Widget 后切路由时上下文会自动更新吗？"
        },
        {
          id: "m32",
          sender: "ai",
          time: "09:24",
          confidence: 0.93,
          text: "支持自动更新。在站点配置开启「SPA 路由自动监听」后，loader.js 会自动监听 History pushState 与 popstate 事件并同步最新 URL 与标题。\n\n若需额外传递业务属性（如当前项目 ID），可在路由切换后调用：\nwindow.OmniDesk?.setContext({ pageType: 'project', projectId: 'pj_01' });",
          citations: ["《Widget SDK SPA 适配文档》", "《Context Bridge API 参考》"]
        }
      ]
    },
    {
      id: "conv_104",
      siteId: "site_corp",
      visitorName: "沈明哲",
      visitorEmail: "shen@hengshida.example",
      hmacVerified: false,
      plan: "潜客 · 官网留资",
      currentUrl: "https://www.liekan.ai/pricing",
      dwellTime: "05分12秒",
      status: "handoff_pending",
      sentiment: "高意向",
      confidence: 0.82,
      updatedAt: "8分钟前",
      summary: "来自官网报价页的企业客户（约 120 人团队），询问私有化部署及多品牌独立域名白标报价，已留下手机号请求商务对接。",
      copilotSuggestion: "沈经理您好，我们完全支持独立私有化部署与多站点白标管理。已为您安排解决方案架构师在 15 分钟内致电沟通，先发您一份《私有化架构与报价清单》供参考。",
      messages: [
        {
          id: "m41",
          sender: "visitor",
          time: "09:20",
          text: "我们集团旗下有 6 个不同品牌的独立官网，需要统一用一个后台管理 AI 客服，同时要求私有化部署，怎么收费？"
        },
        {
          id: "m42",
          sender: "ai",
          time: "09:20",
          confidence: 0.89,
          text: "猎看Agent客服系统（AIChat）原生支持单后台管理多品牌多站点：6 个品牌官网可分别配置独立白标外观、独立域名白名单与隔离知识库，同时汇总到统一坐席工作台。\n\n私有化部署按节点授权与年度维保计费，支持 Docker / Kubernetes 交付并对接贵司内部模型网关。方便留一下您的称呼与联系方式吗？我立即为您转接企业方案顾问。",
          citations: ["《企业私有化部署方案》", "《多站点白标能力白皮书》"]
        },
        {
          id: "m43",
          sender: "visitor",
          time: "09:22",
          text: "我姓沈，手机号 138-0013-8820，今天上午方便电话。"
        },
        {
          id: "m44",
          sender: "system",
          text: "识别到高意向商机线索 · 已自动同步 CRM 并推送至商务坐席队列"
        }
      ]
    },
    {
      id: "conv_105",
      siteId: "site_saas",
      visitorName: "赵子涵",
      visitorEmail: "zhao@yuntu.ai",
      hmacVerified: true,
      plan: "专业版 · 8 席位",
      currentUrl: "https://app.liekan.ai/tasks/4092",
      dwellTime: "01分30秒",
      status: "human_active",
      sentiment: "平和",
      confidence: 0.74,
      updatedAt: "14分钟前",
      summary: "客户咨询批量导入 200 篇 PDF 文档的最佳目录组织方式，当前由值班坐席陈默跟进。",
      copilotSuggestion: "建议按站点或业务线建立顶层知识集，单次支持上传 50 个 PDF 并自动异步分块向量化。",
      messages: [
        {
          id: "m51",
          sender: "visitor",
          time: "09:10",
          text: "我们有 200 份产品 PDF，想分给不同子网站使用，建议怎么上传？"
        },
        {
          id: "m52",
          sender: "agent",
          time: "09:12",
          text: "赵老师您好，我是值班顾问陈默。建议按品牌站点建立对应知识源标签，在导入时勾选「生效站点范围」，检索层会自动按 site_id 做前置权限过滤，互不串库。"
        }
      ]
    }
  ],

  procedures: [
    {
      id: "aop_1",
      name: "账单异常核查与额度减免",
      sites: ["SaaS 客户工作台"],
      requireAuth: true,
      enabled: true,
      hitCount: 84,
      trigger: "当已认证客户询问账单扣费异常、超额调用或申请减免退款时触发",
      tools: ["billing_get_overage_detail", "ticket_create_finance"],
      guardrail: "减免金额 <= 500 元可自动受理；超出 500 元强制挂起并转人工审批",
      steps: "1. 校验用户 HMAC 认证状态；未认证时引导刷新登录态。\n2. 调用 billing_get_overage_detail 获取超额峰值日期与对应 API Key。\n3. 向用户清晰展示日期、调用次数与计费规则出处。\n4. 若用户申请减免且金额 > 500 元，立即输出转人工摘要并切换至待接管队列。"
    },
    {
      id: "aop_2",
      name: "订单物流查询与售后引导",
      sites: ["严选课程商城"],
      requireAuth: true,
      enabled: true,
      hitCount: 162,
      trigger: "当学员查询订单状态、物流单号、纸质教材进度或退换政策时触发",
      tools: ["order_query_logistics", "crm_get_student_profile"],
      guardrail: "禁止口头承诺超出 7 天无理由期限的退款，需核对开课观看进度",
      steps: "1. 从上下文或对话中提取订单号（ORD- 开头）。\n2. 调用 order_query_logistics 获取实时物流节点与预计送达时间。\n3. 同步提示电子讲义获取路径；若物流异常停滞超 48 小时，自动创建售后工单。"
    },
    {
      id: "aop_3",
      name: "官网高意向留资与预约演示",
      sites: ["猎看企业官网"],
      requireAuth: false,
      enabled: true,
      hitCount: 97,
      trigger: "当访客询问私有化部署、定制报价、多站点企业版或明确要求联系销售时触发",
      tools: ["crm_push_lead", "feishu_notify_sales"],
      guardrail: "收集联系方式后必须同步飞书商机群，并在 15 分钟内分配人工商务",
      steps: "1. 结合《企业版与私有化方案》直接回答核心架构与计费维度。\n2. 友好询问客户称呼、手机号及预计接入站点数量。\n3. 获取信息后调用 crm_push_lead 建档，并触发人工商务接管。"
    },
    {
      id: "aop_4",
      name: "API 报错码诊断与排障",
      sites: ["开发者文档中心", "SaaS 客户工作台"],
      requireAuth: false,
      enabled: true,
      hitCount: 215,
      trigger: "当开发者粘贴 HTTP 状态码（401/403/429/500）、HMAC 验签失败或 SDK 跨域报错时触发",
      tools: ["gateway_trace_lookup"],
      guardrail: "严禁在回复中输出完整密钥或未脱敏的内部服务地址",
      steps: "1. 识别错误码类型，检索《API 错误码规范》给出直接排查步骤。\n2. 若包含 Request-ID，调用 gateway_trace_lookup 查询脱敏网关日志。\n3. 提供对应语言（Node.js / Python）的可运行最小代码示例。"
    }
  ],

  connectors: [
    { id: "cn_1", name: "billing_get_overage_detail", protocol: "REST API", endpoint: "https://internal.liekan.ai/v2/billing/overage", auth: "Bearer + mTLS", latency: "84ms", callsToday: 128, status: "healthy" },
    { id: "cn_2", name: "order_query_logistics", protocol: "MCP Server", endpoint: "mcp://orders.haoke.internal/logistics", auth: "MCP Token", latency: "112ms", callsToday: 264, status: "healthy" },
    { id: "cn_3", name: "crm_push_lead", protocol: "REST API", endpoint: "https://crm.liekan.ai/api/leads/intake", auth: "HMAC-SHA256", latency: "95ms", callsToday: 47, status: "healthy" },
    { id: "cn_4", name: "feishu_notify_sales", protocol: "MCP Server", endpoint: "mcp://feishu.internal/card-bot", auth: "App Token", latency: "140ms", callsToday: 31, status: "healthy" },
    { id: "cn_5", name: "gateway_trace_lookup", protocol: "REST API", endpoint: "https://obs.liekan.ai/v1/traces/safe", auth: "API Key", latency: "210ms", callsToday: 89, status: "degraded" }
  ],

  knowledgeSources: [
    { id: "kb_1", title: "猎看产品版本与企业私有化报价白皮书", type: "文档 PDF", sites: ["官网", "控制台"], audience: "公开访客", chunks: 64, status: "synced", updatedAt: "2026-12-04 18:20" },
    { id: "kb_2", title: "https://docs.liekan.ai/sitemap.xml", type: "站点爬虫", sites: ["文档站", "控制台"], audience: "公开访客", chunks: 312, status: "synced", updatedAt: "2026-12-05 06:00" },
    { id: "kb_3", title: "SaaS 账单计费、超额核算与开票 SOP", type: "飞书文档", sites: ["控制台"], audience: "已认证客户", chunks: 48, status: "synced", updatedAt: "2026-12-03 14:15" },
    { id: "kb_4", title: "严选课程发货、签收与七天退款规则", type: "FAQ 集合", sites: ["商城"], audience: "公开访客", chunks: 35, status: "synced", updatedAt: "2026-12-04 11:05" },
    { id: "kb_5", title: "Widget SDK 跨域白名单与 SPA 路由指南", type: "Markdown", sites: ["文档站"], audience: "公开访客", chunks: 29, status: "syncing", updatedAt: "同步中..." }
  ],

  ragChunks: [
    {
      source: "《Widget SDK SPA 适配文档》",
      site: "文档站",
      score: 0.96,
      bm25: 0.92,
      vec: 0.94,
      text: "loader.js 默认开启 History API 劫持监听，自动追踪 pushState、replaceState 与 popstate 路由变更，并将最新 URL、页面标题及停留时长通过 postMessage 同步至对话引擎。"
    },
    {
      source: "《SaaS 账单计费与超额核算 SOP》",
      site: "控制台",
      score: 0.93,
      bm25: 0.89,
      vec: 0.91,
      text: "企业版套餐包含月度基础额度；单月超额调用按阶梯单价自动计费。如因测试脚本误循环导致首次超额，金额在 500 元以内由 AI 受理登记，超出 500 元需转人工财务审核。"
    },
    {
      source: "《多站点白标能力白皮书》",
      site: "官网",
      score: 0.91,
      bm25: 0.86,
      vec: 0.90,
      text: "单租户支持绑定任意数量独立域名站点。各站点通过独立 siteKey 拉取品牌主色、气泡位置、主动触发规则与域名白名单，并在检索层按 site_id 执行强隔离过滤。"
    },
    {
      source: "《课程教材发货与签收指南》",
      site: "商城",
      score: 0.89,
      bm25: 0.88,
      vec: 0.87,
      text: "严选训练营纸质教材在下单后 24 小时内由顺丰速运发出，学员可通过订单号（ORD- 开头）在右下角智能客服中实时查询运单进度与预计送达时间。"
    }
  ]
};
