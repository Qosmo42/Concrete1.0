# AIChat

> **Enterprise AI Agent Customer Service, Lead Conversion & Human-in-the-Loop Platform**  
> 开源、自托管的企业级多站点 **AI Agent 智能客服、营销获客与人机协同系统**。  
> 一套中台同时驱动 **Shadow DOM 网页悬浮挂件**、**独立域名双栏 AI 对话页** 与 **多站点 SEO 友好 FAQ 帮助中心**，贯通 **pgvector 混合检索（Hybrid RAG）**、**双模式 AI 回复（客服解答 + 营销留电）**、**AOP 自然语言业务流程**、**无损人工接管** 与 **AI 原生 CLI 零停机热发布**。

[![CI](https://github.com/yaojingang/AIChat/actions/workflows/ci.yml/badge.svg)](https://github.com/yaojingang/AIChat/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-www.liekan.com-0F62FE?style=flat-square&logo=googlechrome&logoColor=white)](https://www.liekan.com)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Python](https://img.shields.io/badge/Python-%3E%3D3.10%20%7C%20FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8%20ESM-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20pgvector-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![License: MIT](https://img.shields.io/badge/License-MIT-0F62FE?style=flat-square)](./LICENSE)

---

## 在线体验

- **线上体验入口**：[https://www.liekan.com](https://www.liekan.com)  
  可直接访问官网体验 AI Agent 实时流式接待、企业知识问答、业务咨询与留资转化交互效果。

---

## 为什么做 AIChat？

传统在线客服与早期知识库机器人在真实业务落地中普遍面临四大断层：

1. **“只会机械答疑”与“重营销打扰”两极分化**：普通 RAG 机器人不会主动识别高意向访客引导留资；传统营销弹窗又生硬索要手机号导致高跳出率。**AIChat** 内置 **纯客服 / 营销获客 / 客服+营销双模引擎**，先基于知识库专业解答建立信任，再按轮次与意图自然引导留电，并由 AI 自动完成线索清洗、摘要与意向评级。
2. **单一小浮窗难以覆盖全渠道咨询场景**：400px 页内浮窗适合 SaaS 与文档站边看边问，但在 B2B 官网、搜索/信息流广告落地页、公众号与二维码推广场景缺乏品牌背书空间。**AIChat** 原生提供 **页内 Shadow DOM 浮窗 + 1080px 双栏独立对话页 + 独立域名 FAQ 门户** 三大触点，后台按站点一键切换打开方式或双端分流，并支持浮窗对话中途一键无损放大至独立页续聊。
3. **AI 幻觉难控、人工接管断层**：企业客服既要求回答有据可查，又要求关键时刻人工能无缝介入。**AIChat** 采用 `pgvector` 向量语义检索 + 全文检索 + 已发布 FAQ 联合召回，配备 **Agent 提示词管理中心**、置信度护栏、**AOP 自然语言业务流程（Procedures）**；转人工时完整保留上下文与访客轨迹，支持 AI Copilot 辅助回复、无状态验签实时同步与会话自动质检。
4. **多站点运维繁琐、前端/话术迭代周期长**：**AIChat** 原生内置 `omnidesk` CLI 与配套 Agent Skill（`skills/omnidesk-admin`），管理员在 Claude Code / Codex / Cursor 等 AI 工作台中通过 6 位配对短码即可授权接管全量站点运维，并支持前端三端（`console` / `widget` / `faq-portal`）与服务端系统代码的 **在线零停机热更新与秒级回滚**。

---

## 系统全景架构

```mermaid
flowchart TB
  subgraph Channels["C 端全渠道触点层"]
    W["页内悬浮挂件 (omnidesk.js)<br/>Shadow DOM 样式隔离 / 主动迎宾 / 浮窗一键放大"]
    CP["独立 AI 客服对话页 (chat-page.js)<br/>SSR 首屏直出 / 品牌名片轮播 / 常驻极速留电条"]
    FP["多站点 FAQ 帮助中心 (faq-portal)<br/>Handlebars SSR / JSON-LD / 独立 CNAME 域名"]
    DL["零代码直链 & 推广二维码<br/>广告落地页 / 公众号菜单 / 官网 CTA"]
  end

  subgraph Edge["Nginx 边缘分流网关 (infra/nginx)"]
    GW["多域名硬件级分流 ($is_console_host)<br/>SSE 零缓冲流式代理 / 静态热发布产物挂载<br/>非管理台域名严格封禁后台 SPA 与管理接口"]
  end

  subgraph Backend["核心业务与实时网关 (apps/api · NestJS 11 + Socket.IO)"]
    SITE["多站点与双域名中心<br/>接入遥测诊断 / 独立客服域名 / 独立 FAQ 域名"]
    CHAT["会话状态机与人机协同<br/>SSE 流式对话 / 一次性接力票据 / syncToken 同步"]
    LEAD["营销留资与归因中心<br/>7 大采集渠道 / 5 类入口归因 / AI 线索清洗导出"]
    FAQM["FAQ 工作流与提示词中心<br/>修订审核发布 / 行业场景 Prompt 模板编排"]
    REL["CLI 授权与零停机热发布引擎<br/>6 位短码永久令牌 / 三端页面与系统代码热更新"]
  end

  subgraph AIEngine["统一 AI Agent 运行时 (apps/ai-engine · FastAPI)"]
    LLM["多供应商动态模型网关<br/>OpenAI 兼容 / DeepSeek / Claude / 按场景路由"]
    RAG["Hybrid RAG & 文档解析管线<br/>PDF/DOCX/MD 语义切片 / pgvector + 全文 + FAQ 联合召回"]
    AGENT["双模式 Agent & AOP 流程护栏<br/>客服解答 + 自然留电引导 / 置信度阈值 / MCP & REST 工具"]
    QA["自进化闭环引擎<br/>线索结构化清洗 / 会话自动质检 / 知识缺口挖掘生成 FAQ"]
  end

  subgraph Storage["数据与存储基座"]
    PG[("PostgreSQL 16 + pgvector<br/>多租户站点隔离 / 向量索引 / AES-256-GCM 密文存储")]
    RD[("Redis 7<br/>域名路由缓存 / 速率限制 / 60s 一次性接力票据")]
    S3[("MinIO (S3 兼容)<br/>品牌素材只读代理 / 知识库原始文档")]
  end

  W --> GW
  CP --> GW
  FP --> GW
  DL --> GW
  GW --> SITE
  GW --> CHAT
  GW --> FAQM
  GW --> REL
  CHAT --> AGENT
  CHAT --> LEAD
  AGENT --> LLM
  AGENT --> RAG
  LEAD --> QA
  FAQM --> QA
  SITE --> PG
  CHAT --> PG
  CHAT --> RD
  SITE --> S3
  RAG --> PG
  LLM --> PG
```

---

## 核心特性

### 1. 全渠道三形态访客触点（浮窗 SDK + 独立对话页 + FAQ 帮助中心）
- **零污染嵌入挂件（`apps/widget/src/omnidesk.js`）**：单行异步脚本接入任意官网、SaaS 控制台、文档站或商城；采用 Shadow DOM 彻底隔离宿主样式，支持 SPA 路由追踪、URL 停留时长主动迎宾、HMAC-SHA256 登录用户身份验签。
- **高转化双栏独立对话页（`apps/widget/src/chat-page.js` + SSR `/chat/:siteKey`）**：
  - 后台按站点自由切换 **页内悬浮窗**、**点击跳转独立对话页**（支持新标签页 / 居中独立窗 / 当前页，内置浏览器拦截自动降级）或 **PC/移动双端智能分流**。
  - 左侧主对话区支持置顶公告、富文本 `==重点高亮==` 欢迎语、SSE 真流式逐字输出、快捷提问胶囊条与 **常驻极速留电条**；右侧品牌名片栏支持 1–5 张海报轮播、企业简介、官方热线一键复制/拨号、微信二维码与热门 FAQ 联动。
  - **跨端无损会话接力**：访客在页内小浮窗沟通数轮后点击顶栏「独立大窗打开」，通过 60 秒 Redis `GETDEL` 一次性安全票据无缝迁移在途对话上下文，并保留原始落地页 `sourceUrl` 与 `entry_channel` 转化归因。
  - **免 SDK 获客物料**：后台直接生成独立咨询直链、免 SDK 按钮 HTML 代码，并支持纯前端一键导出高清推广二维码 PNG，以及绑定客户自有客服域名（如 `kf.brand.com`）。
- **多站点独立域名 FAQ 门户（`apps/faq-portal` + `packages/faq-engine`）**：
  - 基于安全沙盒化 Handlebars 的服务端 SSR 帮助中心，内置搜索、分类导航、Markdown 自动目录（TOC）、阅读反馈、客服联动 CTA 以及对搜索引擎与 AI 搜索（GEO/SEO）友好的 `FAQPage` JSON-LD 结构化数据。
  - 支持每个站点绑定独立 FAQ CNAME 域名（如 `help.brand.com`），自动签发 TLS 放行校验。

### 2. 双模式 AI Agent、提示词中心与混合检索（Hybrid RAG）
- **三种业务接待模式**：站点可按业务阶段切换 **纯客服答疑（`service`）**、**客服 + 营销双模（`hybrid`）** 或 **高转化获客模式（`marketing`）**，精细控制留电卡片弹出时机、频次上限与已留资访客免打扰逻辑。
- **Agent 提示词管理中心（Prompts Center）**：集中管理全局与站点级人设、语气护栏、行业场景模板（企业软件、工业制造、教育咨询、电商零售等）、留电引导话术与在线联调沙盒。
- **知识库 + FAQ 联合混合召回**：支持上传解析 PDF / DOCX / Markdown / TXT 文档、站点网页抓取与 API 同步；语义分块后写入 PostgreSQL `pgvector`，对话时融合向量余弦相似度、关键词全文匹配与已发布 FAQ 联合排序，并支持按站点范围（全局共享或指定站点私有）严格隔离。
- **多模型供应商与按场景路由**：后台支持可视化接入 OpenAI 兼容网关、DeepSeek、Anthropic Claude 等多家模型供应商（API Key 采用 **AES-256-GCM** 主密钥加密落库），按「意图路由 / 深度推理对话 / 向量 Embedding / 线索清洗 / 自动质检 / FAQ 生成」独立指派最优模型。

### 3. 人机协同工作台、营销线索池与自进化质检
- **实时人机协同工作台（Inbox）**：多站点会话聚合、AI 置信度与引用溯源展示、坐席一键接管（Takeover）与交回 AI（Handback）、内部私密备注（`internal_note` 绝不下发访客端）、AI Copilot 智能回复草稿；坐席回复通过 `syncToken` 验签在 3 秒内推送至访客浮窗与独立对话页并触发柔和 Web Audio 提示音。
- **全渠道线索管理与 AI 清洗（Leads）**：覆盖内联留电卡、对话自然语言自动提取、独立页常驻留电条、快捷按钮、文本粘贴解析、手动录入与 Webhook 等 7 类采集渠道；AI 自动提取姓名、电话、微信、邮箱、公司、需求摘要与意向评分，支持去重归并、跟进状态流转与 CSV 导出。
- **自动质检与自进化 FAQ（Auto QA & FAQ Mining）**：自动对历史会话进行准确性、服务态度与解决度质检打分，识别高频未命中知识缺口，一键由真实对话提炼生成标准 FAQ 草案，经版本修订审核后发布上线并同步回流向量库。

### 4. AI 原生 CLI 技能化运维与零停机热发布
- **永久设备配对与细粒度权限域**：内置 `@omnidesk/cli`（`omnidesk` 命令）与 `skills/omnidesk-admin` 技能包；通过 `OMD-XXXXXX` 6 位配对短码在后台审批签发设备令牌（支持 `read`、`ops:write`、`web:deploy`、`auth:admin` 权限域与随时一键吊销）。
- **零停机热更新与秒级回滚**：支持通过 CLI 或后台在线热发布 `console`（管理中台）、`widget`（浮窗挂件 + 独立对话页）、`faq-portal`（帮助中心主题）以及 `system`（服务端全栈代码），所有版本均保留快照与 SHA-256 校验，支持秒级回滚。

---

## 仓库目录与代码结构

本项目采用 **npm workspaces + Python FastAPI** 全栈 Monorepo 架构：

```text
AIChat/
├── apps/
│   ├── api/                        # 核心业务与实时网关 (Node.js 22 + NestJS 11 + TypeScript + Socket.IO)
│   │   └── src/
│   │       ├── common/             # 全局鉴权守卫 (JWT + CLI Token)、AES-256-GCM 加密与 SSRF 防护、审计与异步任务
│   │       ├── db/                 # PostgreSQL 连接池、自动幂等 SQL 迁移器 (002~012) 与种子数据
│   │       ├── infra/              # Redis 客户端、MinIO/S3 对象存储服务、FastAPI 内部 RPC 客户端
│   │       ├── lib/                # 独立对话页配置消毒、Prompt 默认模板库、安全 Markdown/TOC 渲染、Origin 校验
│   │       ├── realtime/           # Socket.IO 坐席工作台实时事件网关
│   │       └── modules/            # 24 个核心业务控制器与领域服务 (站点/挂件/独立对话页/会话/线索/知识库/FAQ/提示词/AI路由/热发布/CLI等)
│   ├── ai-engine/                  # 统一 AI Agent 运行时引擎 (Python 3.10+ + FastAPI + psycopg)
│   │   └── app/
│   │       ├── main.py             # 双模式流式对话编排、AOP 护栏、Copilot 建议、自动质检与接口入口
│   │       ├── gateway.py          # 多供应商 LLM / Embedding 动态解密调用网关与 30s 运行时配置缓存
│   │       ├── rag_and_docs.py     # PDF/DOCX/MD 解析、语义分块与 pgvector + 全文 Hybrid RAG 检索
│   │       ├── lead_cleaner.py     # 营销线索非结构化文本提取、去噪清洗与意向评分管线
│   │       ├── faq_pipeline.py     # 会话知识缺口挖掘与标准 FAQ 自动生成管线
│   │       └── crypto_utils.py     # 跨语言 AES-256-GCM 密钥解密与 PII 隐私脱敏工具
│   ├── console/                    # 运营、坐席与超级管理员中台 (React 19 + Vite 6 + TanStack Query)
│   │   └── src/
│   │       ├── pages/              # 15 个核心业务页面 (总览/工作台/线索池/多站点/提示词中心/知识库/FAQ/关键词/AI供应商/流程质检/沙盒/CLI发版/账号等)
│   │       └── components/         # 全局布局、数据可视化图表、独立对话页可视化编辑器、FAQ 门户配置面板
│   ├── widget/                     # C 端访客触点前端构建工程 (零框架原生高性能 JS/CSS)
│   │   └── src/
│   │       ├── omnidesk.js         # Shadow DOM 网页悬浮挂件 SDK (支持 3 种打开模式、主动触发、跨端票据接力)
│   │       ├── chat-page.js        # 独立域名双栏 AI 客服对话页前端交互引擎 (SSE 流式、极速留电条、轮播与提示音)
│   │       ├── chat-page.css       # 独立对话页响应式样式表 (桌面居中大窗 / 全屏模式 / 移动端 dvh 自适应)
│   │       └── preview.html        # 本地独立挂件调试预览页
│   ├── faq-portal/                 # 多站点独立域名 FAQ 帮助中心主题工程
│   │   └── themes/default/         # 默认响应式主题模板 (layout / home / list / detail / unavailable + 静态资源)
│   └── cli/                        # 管理员全量运维与热发布命令行工具 (@omnidesk/cli -> omnidesk.mjs)
├── packages/
│   ├── faq-engine/                 # 安全 Handlebars 模板编译、CSS/URL 消毒、JSON-LD 构建与主题冒烟测试引擎
│   ├── shared/                     # 跨端共享 TypeScript 领域模型与协议类型定义
│   └── ui-tokens/                  # 统一视觉设计令牌 (CSS Variables)
├── skills/
│   └── omnidesk-admin/             # 开箱即用的 AI 工作台管理员 Skill (含 CLI 执行体、安装脚本与运维参考手册)
├── infra/
│   ├── nginx/default.conf.template # 多域名分流、SSE 零缓冲流式转发与热发布静态资源网关配置
│   ├── postgres/init/              # PostgreSQL 16 初始化脚本 (pgvector / pg_trgm 扩展与基础核心表结构)
│   ├── baota/                      # 宝塔面板 / 多站点宿主机零冲突高位端口自动避让启动脚本与反代模板
│   └── systemd/                    # Linux 宿主机混合部署 systemd 守护进程单元模板
├── prototype/                      # 零依赖纯静态高保真交互原型 (无需后端即可在浏览器完整体验设计交互)
├── docs/                           # 10 份完整产品调研、技术架构、UI 规范与各阶段深度迭代工程方案
├── docker-compose.yml              # 本地开发基础设施编排 (PostgreSQL 16 + pgvector / Redis 7 / MinIO / Nginx)
└── docker-compose.prod.yml         # 生产环境全栈容器编排覆盖文件 (含 API / AI Engine 健康检查与热发布卷挂载)
```

---

## 快速开始

### 方式一：生产级全栈 Docker Compose 一键部署（推荐）

仅需安装 **Docker** 与 **Docker Compose v2**，即可拉起包含数据库、向量引擎、缓存、对象存储、FastAPI AI 引擎、NestJS 核心服务与 Nginx 分流网关的完整生产栈：

```bash
# 1. 克隆仓库
git clone https://github.com/yaojingang/AIChat.git
cd AIChat

# 2. 复制生产环境配置模板，并替换其中的随机强密钥与公网域名
cp .env.production.example .env
# 可使用 openssl rand -hex 32 生成 APP_MASTER_KEY / JWT_SECRET / INTERNAL_API_TOKEN 及数据库密码

# 3. 构建并启动全栈容器组
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build

# 4. 查看服务健康状态
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
```

启动完成后（默认网关绑定 `127.0.0.1:18788`，可通过宿主机 Nginx/Caddy 反代 HTTPS，或将 `GATEWAY_BIND_IP` 设为 `0.0.0.0` 直接访问）：
- **管理中台入口**：`http://127.0.0.1:18788`（首次启动自动创建 `.env` 中配置的 `ADMIN_INIT_USERNAME` / `ADMIN_INIT_PASSWORD` 超级管理员账号）
- **网关健康检查**：`http://127.0.0.1:18788/healthz` 及 `http://127.0.0.1:18788/api/health`
- **开箱体验提示**：登录管理后台后，可在「多站点接入」一键初始化预置行业示例站点（自动生成演示知识库、FAQ 门户与独立 AI 对话页 `/chat/<siteKey>`），并在「AI 供应商」填入任意 OpenAI 兼容 / DeepSeek / Claude API Key 即可开启真实大模型流式接待。

---

### 方式二：宝塔面板 / 多站点云服务器零冲突一键部署

针对已运行多个网站、MySQL、Redis 或监控组件的宝塔面板云服务器，仓库内置了**零侵入隔离启动脚本**（自动检测并避让已占用端口、自动通过 `openssl` 生成全套高强度生产密钥与管理员初始密码，仅绑定 `127.0.0.1` 回环端口）：

```bash
git clone https://github.com/yaojingang/AIChat.git
cd AIChat
bash infra/baota/bootstrap-baota.sh cs.yourdomain.com
```

脚本执行完毕后会输出实际分配的本地网关端口、管理员初始随机密码，并可参照 [`infra/baota/baota-nginx-proxy.conf.example`](./infra/baota/baota-nginx-proxy.conf.example) 在宝塔站点反向代理中粘贴完成 HTTPS 接入（特别保留 SSE 流式 `proxy_buffering off` 支持）。

---

### 方式三：本地全栈源码开发调试

环境要求：**Node.js >= 22**、**npm >= 10**、**Python >= 3.10**、**Docker**。

```bash
# 1. 安装依赖、准备开发环境变量并构建前端与共享包（避免 Linux 下 Docker 自动创建 root 权限空目录）
npm install
cp -n .env.example .env
mkdir -p data/releases
npm run build

# 2. 启动基础依赖容器 (PostgreSQL 16 + pgvector :54388, Redis :6388, MinIO :9100, Gateway :8788)
npm run docker:up

# 3. 执行数据库增量迁移
npm run db:migrate

# 4. 启动 Python FastAPI AI 引擎 (:8100)
cd apps/ai-engine
python3 -m venv .venv && source .venv/bin/activate
pip install -e .
uvicorn app.main:app --reload --host 127.0.0.1 --port 8100

# 5. 新开终端启动 NestJS API (:3100) 与 React Console 热更新开发服 (:5178)
npm run dev:api
npm run dev:console
```

常用开发访问地址：
- **React 管理中台（Vite HMR）**：`http://127.0.0.1:5178`（或通过 Nginx 统一网关 `http://127.0.0.1:8788`）
- **后端 API 健康检查 / Swagger**：`http://127.0.0.1:3100/api/health`、`http://127.0.0.1:3100/api/docs`
- **AI 引擎 OpenAPI 文档**：`http://127.0.0.1:8100/docs`
- **挂件本地调试页**：`http://127.0.0.1:8788/widget/preview.html`

---

### 方式四：零依赖 UI 原型极速预览（无需 Docker 与数据库）

如果只想快速浏览系统的交互设计与多端嵌入沙盒，可直接启动 `prototype/` 静态原型：

```bash
npm run prototype
# 浏览器访问 http://127.0.0.1:8788
# 对话交互实验室：http://127.0.0.1:8788/widget-studio.html
# 官网嵌入示例页：http://127.0.0.1:8788/demo-site.html
```

---

## AI 原生 CLI 与 Agent Skill 运维

AIChat 将后台全量管理能力与代码热更新能力封装为统一的 `omnidesk` CLI 及 AI Agent 技能包（详见 [`skills/omnidesk-admin/SKILL.md`](./skills/omnidesk-admin/SKILL.md)）：

```bash
# 1. 一键安装 CLI 与 Agent Skill 到本机（支持 Claude Code / Codex / Cursor 等工作台自动发现）
bash skills/omnidesk-admin/scripts/install.sh

# 2. 发起设备短码配对登录（在管理后台「CLI 发布 -> 设备授权」核对 6 位短码批准即可）
omnidesk auth login \
  --profile prod \
  --server "https://cs.yourdomain.com" \
  --web-url "https://cs.yourdomain.com" \
  --name "MacBook-Admin" \
  --scopes "read,ops:write,web:deploy,auth:admin"

# 3. 常用运维与自动化管理示例
omnidesk health --json
omnidesk dashboard --range 7d --json
omnidesk sites list --json
omnidesk leads export --out ./leads.csv
omnidesk knowledge reindex --wait --json

# 4. 前端三端与服务端全栈代码零停机热发布 / 秒级回滚
omnidesk web deploy --target widget --note "升级独立对话页样式" --json
omnidesk web deploy --target console --note "更新运营看板" --json
omnidesk web deploy --target faq-portal --theme default --note "优化帮助中心排版" --json
omnidesk system deploy --note "线上热更新全栈服务代码" --json
omnidesk web rollback WIDGET-20261214-001 --json
```

---

## 安全与生产级护栏

- **管理台与公开域名硬件级隔离**：Nginx 通过 `CONSOLE_HOST_REGEX` 严格校验访问 `Host`，客户自定义 FAQ 域名与独立客服域名仅放行公开对话、SSE 流式接口与公开静态资源，访问管理台 SPA 或后台管理 API 直接返回 `404`。
- **强密钥启动保护与密文落库**：生产环境（`NODE_ENV=production`）强制拦截任何开发默认弱密钥；AI 模型供应商密钥及敏感配置统一采用 `APP_MASTER_KEY` 进行 **AES-256-GCM** 加密存储。
- **跨端零信任票据与消息验签**：宿主登录态与浮窗切大窗采用 60 秒 TTL 的 Redis `GETDEL` 一次性票据接力，首屏消费后立即抹除 URL 参数；访客端增量拉取人工坐席回复强制校验 `HMAC-SHA256` 派生的 `syncToken`，且物理过滤 `internal_note = TRUE` 的内部坐席备注。
- **XSS 与 SSRF 纵深防御**：品牌图片上传强制校验二进制文件头 Magic Bytes（仅放行 PNG/JPEG/WebP/GIF/ICO，**严禁上传 SVG** 并附带 `X-Content-Type-Options: nosniff`）；独立对话页富文本与 FAQ 自定义 CSS 全量转义消毒；外部 Webhook 与自定义 AI 端点默认拦截云元数据地址（`169.254.169.254`）与私网回环探测。
- **SEO 权重隔离**：独立 AI 对话页默认输出 `X-Robots-Tag: noindex, nofollow` 与独立域名 `Disallow: /`，防止动态会话页稀释主站与 FAQ 帮助中心搜索引擎权重。

---

## 架构与设计文档索引

仓库 [`docs/`](./docs) 目录完整保留了从前期全球标杆调研到历次核心架构升级的工程设计文档：

1. [`01-全球顶级AI客服系统调研报告.md`](./docs/01-全球顶级AI客服系统调研报告.md) — 全球标杆 AI 客服产品架构、多端适配与 Agent 能力横向拆解
2. [`02-技术架构与技术栈设计.md`](./docs/02-技术架构与技术栈设计.md) — 系统分层、技术选型、多端 SDK、AI 运行时与核心数据模型
3. [`03-UI设计规范.md`](./docs/03-UI设计规范.md) — 中台视觉设计令牌、布局体系与组件交互规范
4. [`04-顶级AI客服对话界面UI与交互设计规范.md`](./docs/04-顶级AI客服对话界面UI与交互设计规范.md) — C 端访客对话体验、流式反馈与微交互规范
5. [`05-技术栈调研与完整开发方案.md`](./docs/05-技术栈调研与完整开发方案.md) — 全栈 Monorepo 工程化落地与模块拆分方案
6. [`06-CLI技能化运维与AI能力中心迭代方案.md`](./docs/06-CLI技能化运维与AI能力中心迭代方案.md) — 设备短码配对、多供应商模型中心与零停机热发布设计
7. [`07-多站点归属架构与示例站点迭代方案.md`](./docs/07-多站点归属架构与示例站点迭代方案.md) — 多站点资源隔离、接入遥测诊断与一键演示站体系
8. [`08-客户对话体验与双模式AI回复（客服+营销留电）升级方案.md`](./docs/08-客户对话体验与双模式AI回复（客服+营销留电）升级方案.md) — SSE 真流式输出、客服+营销双模策略与 AI 线索清洗闭环
9. [`09-FAQ前台多站点域名绑定与CLI主题化迭代方案.md`](./docs/09-FAQ前台多站点域名绑定与CLI主题化迭代方案.md) — 多域名 SSR 帮助中心、安全 Handlebars 主题引擎与 On-Demand TLS
10. [`10-独立AI客服对话页与跳转域名模式迭代方案.md`](./docs/10-独立AI客服对话页与跳转域名模式迭代方案.md) — 独立双栏对话页、三种打开模式、跨域名票据接力与全渠道转化归因

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源，欢迎自由部署、二次开发与提交 PR / Issue 共建。  
如需快速体验线上运行效果，请访问 **[www.liekan.com](https://www.liekan.com)**。
