# 猎看Agent客服系统（AIChat）迭代升级方案：FAQ 模块分级开关、多站点独立域名绑定与 CLI 主题化 UI 迭代（v2.0 终版）

> 文档版本：v2.0（深度代码级 Review 完善终版 · 待确认实施）  
> 适用项目：猎看Agent客服系统 / AIChat（`AI客服系统`）  
> 关联代码基线：[faq.service.ts](../apps/api/src/modules/faq.service.ts)、[faq-public.controller.ts](../apps/api/src/modules/faq-public.controller.ts)、[faq-docs.controller.ts](../apps/api/src/modules/faq-docs.controller.ts)、[faq-markdown.ts](../apps/api/src/lib/faq-markdown.ts)、[releases.controller.ts](../apps/api/src/modules/releases.controller.ts)、[demo-site.service.ts](../apps/api/src/modules/demo-site.service.ts)、[default.conf](../infra/nginx/default.conf.template)、[apps/cli/src/index.ts](../apps/cli/src/index.ts)

---

## 0. 本轮深度 Review 发现与补全清单（v1.0 → v2.0）

逐文件对照当前代码库对 v1.0 方案进行了工程与安全双维度 Review，发现 **10 处关键工程盲区或潜在缺陷**，已全部在 v2.0 终版中闭环修正：

| # | Review 发现的问题 / 隐患 | v2.0 终版修正方案 |
| :-: | :--- | :--- |
| **1** | **Nginx `if` 内 `proxy_pass` / `try_files` 语法陷阱与管理台域名硬编码**：Nginx 不允许在 `if` 中写 `try_files` 或带 URI 的 `proxy_pass`；且静态 `default.conf` 若未动态注入管理台 Host，生产部署换域名后会误把管理台判成客户 FAQ 域名。 | 采用官方 `nginx:1.27-alpine` 内置 `/etc/nginx/templates/default.conf.template`（从 `.env` 注入 `CONSOLE_HOST_REGEX`，默认放行 `localhost`/`127.0.0.1`）；`location /` 通过 `if ($is_console_host = 0) { return 418; }` + `error_page 418 = @faq_portal;` 转发至命名 location，并在 `@faq_portal` 中通过 `rewrite ^/(.*)$ /_portal/$1 break;` 代理给后端，100% 符合 Nginx 规范且零误伤管理台。 |
| **2** | **NestJS 全局前缀排除（`setGlobalPrefix`）路由爆炸与直访风险**：v1.0 将 `/`, `/list`, `/p/:slug`, `/robots.txt` 等全挂在 NestJS 根路由，既容易遗漏又会与 API 根路径冲突。 | 自定义域名所有页面请求由 Nginx `@faq_portal` 统一重写到内部前缀 `/_portal/*`（`main.ts` 仅需新增排除 `_portal` 与 `_portal/*path`，管理台域名下 Nginx 封禁 `/_portal/` 直访），同时保留 `/faq`、`/faq/*path`、`/sitemap-faq.xml` 系统默认路径入口。 |
| **3** | **多端模板引擎漂移与 CLI 单文件打包风险**：`apps/api` 未安装 `handlebars`，若 API、构建脚本与 `apps/cli`（esbuild 单文件）各自实现模板校验，极易出现“本地预览通过、线上渲染异常”的漂移。 | 新增共享工作区包 `packages/faq-engine`，统一提供 **安全沙箱 Handlebars 渲染器**（严格禁用原型链访问）、白名单 Helpers、**模板包契约校验器** 与 **标准 4 页冒烟 Fixture**；`apps/api`、`apps/faq-portal`、`apps/cli` 三端共用同一套引擎并验证 esbuild 单文件零警告打包。 |
| **4** | **自定义域名挂载 AI 客服浮窗时的 SSE 缓冲与跨域隐患**：`apps/widget/src/omnidesk.js` 会以当前脚本所在 Origin 作为 `API_BASE`，若自定义域名未同时放行无缓冲 SSE 接口 `/api/v1/widget/chat/stream`，客服回复会失去逐字流式体验。 | Nginx 明确将 `/widget/*`、`/api/v1/widget/chat/stream`（`proxy_buffering off`）、`/api/v1/widget/*` 与 `/api/v1/public/*` 对两类 Host 放行；管理接口 `/api/*`（除上述公开/挂件接口）与 `/socket.io/` 在自定义域名上直接返回 `404`。 |
| **5** | **Markdown 渲染缺少标题锚点 ID 且历史 `answer_html` 缓存会令 TOC 失效**：[faq-markdown.ts](../apps/api/src/lib/faq-markdown.ts#L83) 当前输出 `<h2>` 无 `id`，且数据库旧记录的 `answer_html` 也不含锚点。 | 升级 `faq-markdown.ts` 新增 `renderSafeMarkdownWithToc()`，自动为 `<h2>/<h3>` 生成确定性 `id="sec-1"` 并提取目录数组 `toc`，同时保留代码块语言标签（`data-lang`）；详情页统一基于 `answer_md` 实时渲染（配合内存缓存），确保所有存量与新增 FAQ 的 TOC 100% 生效。 |
| **6** | **静态资源强缓存无法热更 + 多主题回滚误伤 + 原子切换遗漏 `.hbs`**：远程纯文本修改 `portal.css`（不改文件名）若设 `immutable` 缓存会死缓存 1 年；`web_releases` 回滚未按 `theme_key` 隔离会误关其他主题；`syncReleaseToActiveDir` 未把 `.hbs` 纳入 Phase 2 原子切换。 | ① 模板统一用 `{{assetUrl "portal.css"}}` 自动追加 `?v=<activeReleaseNo>` 破缓存，Nginx 设常规 `max-age=86400`，`release-meta.json` 严禁缓存；② `ReleasesController` 锁键、激活态更新与回滚全部按 `(tenant_id, target, theme_key)` 严格隔离，且发版/回滚后即时清模板内存缓存；③ 将 `.hbs`/`theme.json` 加入 Phase 2 原子替换列表。 |
| **7** | **旁路入口未受开关约束 + 删站缓存残留 + 侧边栏加载闪烁**：`conversations.controller.ts` 解决会话自动沉淀、`GET /api/v1/public/faqs` 与反馈接口未校验两级开关；删站后 Redis 域名缓存未清理；侧边栏单拉配置会闪烁。 | ① `auto_on_resolve` 自动沉淀与所有 `/api/v1/public/faqs*` 接口全部接入两级开关校验；② `DemoSiteService.deleteSiteSafely` 及域名变更事务后主动精准失效 Redis 域名缓存；③ `GET /api/v1/dashboard/overview` 附带轻量 `moduleFlags`，`GET /api/v1/sites` 附带 `faqConfig` 与 `faqDomains`，侧边栏零额外请求、零闪烁。 |
| **8** | **安全边界补全（XSS / 重定向循环 / 路径穿越 / 域名劫持）**：`customCss` 存在 `</style><script>` 注入风险；`redirectUrl` 可能填成本站自己造成死循环；`--theme` 参数未校验可能导致目录穿越；可能误绑后台域名。 | 落地 4 项硬安全校验：① `customCss` 入库与渲染双端清洗并限长 20KB；② `redirectUrl` 仅允许 `http/https` 且做自循环检测与运行时熔断；③ `themeKey` 严格匹配 `/^[a-z0-9][a-z0-9-]{0,47}$/`；④ 域名严格 RFC 1123 校验并禁止绑定 `localhost`/IP/管理台域名。 |
| **9** | **双模式路由模板耦合（自定义域名 vs 系统默认路径）**：若模板内硬编码 `/faq/p/...` 或 `/p/...`，同一套主题无法同时兼容两种访问模式。 | 后端渲染上下文与 `faq-engine` 统一提供路径构造 Helpers（`{{homeUrl}}`、`{{listUrl}}`、`{{detailUrl slug}}`、`{{categoryUrl cat}}`、`{{tagUrl kw}}`、`{{sitemapUrl}}`），按访问模式自动输出 `/p/:slug` 或 `/faq/site/:siteKey/p/:slug`，同一主题两用零死链；首页热门词自动对接 `business_keywords` 命中 Top 8。 |
| **10** | **无仓库远程预览的数据源与关闭态预览缺失**：站点前台未开放时，运营或 AI 仍需要在上线前用该站真实 FAQ 数据预览 UI 改造效果。 | 新增需 `read` 鉴权的 `GET /api/v1/faqs/portal-preview-data?siteId=` 接口（忽略前台关闭开关，返回站点完整预览快照）；`omnidesk faq-portal preview` 基于 Node 原生 `node:http` 实现零依赖热预览服务（改完模板刷新浏览器即刻生效），并支持 `--mock` 离线模式。 |

---

## 1. 总体架构与核心数据流

```mermaid
flowchart TB
    Visitor["访客 / 搜索引擎 / AI 爬虫"]

    subgraph Edge["Nginx 网关 (default.conf.template · 支持 CONSOLE_HOST_REGEX)"]
        HostMap{"map $http_host\n$is_console_host"}
        ConsoleRoute["管理中台域名\n(localhost / admin.yourco.com)"]
        CustomRoute["客户自定义 FAQ 域名\n(help.brand-a.com / faq.brand-b.cn)"]
    end

    subgraph StaticStore["零停机热发布目录 (/data/releases)"]
        RelConsole["console/current"]
        RelWidget["widget/current"]
        RelFaq["faq-portal/<themeKey>/current\n(theme.json + *.hbs + partials/* + assets/*)"]
    end

    subgraph ApiCore["NestJS 核心服务 (apps/api)"]
        PortalGuard["Host 识别 + 两级开关 & 兜底决策\n1. 平台总开关 & 前台总开关 & 聚合页开关\n2. 站点 FAQ 开关 & 前台开关\n3. 关闭动作: 301/302跳转(防循环) / 404 / 503维护页\n4. 跨站内容隔离 + 主域 301 规范化"]
        FaqEngine["共享沙箱引擎 (packages/faq-engine)\nHandlebars 严格模式 + 路径Helpers\n+ Markdown TOC + 内存缓存 + 兜底渲染"]
        ReleaseApi["ReleasesController\n按 (target, themeKey) 隔离锁/激活态\n语法+冒烟试渲染门禁 / MinIO归档 / export拉取"]
    end

    subgraph CliSkill["CLI & Skill v1.3.0 UI 迭代闭环"]
        AiAgent["AI 客户端 + omnidesk-admin Skill v1.3.0\n(含 faq-portal-ui-workflow.md 模板契约)"]
        CliBin["omnidesk CLI (单文件集成 faq-engine)\nfaqs config / sites faq-config / sites domains\nfaq-portal themes|pull|preview\nweb deploy|releases|rollback --target faq-portal"]
    end

    Visitor --> HostMap
    HostMap -->|"= 1 (后台白名单)"| ConsoleRoute
    HostMap -->|"= 0 (客户域名 · 封禁后台与管理API)"| CustomRoute

    ConsoleRoute -->|"/ , /inbox , /sites ..."| RelConsole
    ConsoleRoute -->|"/faq , /faq/* , /sitemap-faq.xml"| PortalGuard
    CustomRoute -->|"@faq_portal -> rewrite /_portal/*"| PortalGuard
    CustomRoute -->|"/faq-assets/<themeKey>/*"| RelFaq
    CustomRoute -->|"/widget/* & /api/v1/widget/* (含SSE) & /api/v1/public/*"| RelWidget

    PortalGuard -->|"放行渲染"| FaqEngine
    FaqEngine -->|"读取当前激活主题"| RelFaq

    AiAgent --> CliBin
    CliBin -->|"pull 拉取 / dry-run 试渲染 / deploy / rollback"| ReleaseApi
    ReleaseApi -->|"原子切换 + 清缓存"| RelFaq
```

---

## 2. 数据库迁移与配置模型（`008_faq_portal_and_domains.sql`）

### 2.1 数据库 Schema 变更

新增迁移文件 `apps/api/src/db/migrations/008_faq_portal_and_domains.sql`：

```sql
-- 1. 站点表新增 FAQ 前台与域名策略配置列
ALTER TABLE sites
  ADD COLUMN IF NOT EXISTS faq_config_json JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. 站点独立 FAQ 域名绑定表（全局域名唯一，O(1) Host 查找）
CREATE TABLE IF NOT EXISTS site_faq_domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  protocol TEXT NOT NULL DEFAULT 'https' CHECK (protocol IN ('http', 'https')),
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'failed')),
  dns_record_type TEXT NOT NULL DEFAULT 'CNAME' CHECK (dns_record_type IN ('CNAME', 'A')),
  resolved_targets TEXT[] NOT NULL DEFAULT '{}',
  last_checked_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (domain)
);
CREATE INDEX IF NOT EXISTS idx_site_faq_domains_site
  ON site_faq_domains(site_id, is_primary DESC, created_at ASC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_site_faq_domains_single_primary
  ON site_faq_domains(site_id) WHERE is_primary = TRUE;

-- 3. 扩展 web_releases 支持 faq-portal 目标与多主题槽位 (theme_key)
ALTER TABLE web_releases
  ADD COLUMN IF NOT EXISTS theme_key TEXT NOT NULL DEFAULT 'default';
ALTER TABLE web_releases DROP CONSTRAINT IF EXISTS web_releases_target_check;
ALTER TABLE web_releases
  ADD CONSTRAINT web_releases_target_check CHECK (target IN ('console', 'widget', 'faq-portal'));
CREATE INDEX IF NOT EXISTS idx_web_releases_tenant_target_theme
  ON web_releases(tenant_id, target, theme_key, created_at DESC);
```

### 2.2 两级配置结构与安全约束

#### A. 平台级配置（`tenants.model_policy_json.faqModule` + 原 `faqAutomation`）
| 字段 | 类型 | 默认值 | 作用与联动范围 |
| :--- | :--- | :--- | :--- |
| `moduleEnabled` | `boolean` | `true` | **FAQ 模块总开关**。关闭后：① 暂停会话解决自动沉淀；② 关闭所有对外公开 FAQ 页面、Sitemap 与 `/api/v1/public/faqs*`；③ 历史 FAQ 数据、版本与知识库引用完整保留。 |
| `hideMenuWhenDisabled` | `boolean` | `false` | 当 `moduleEnabled=false` 时是否在左侧边栏隐藏「FAQ 中心」与「帮助中心」（在 `/sites` 与 `/faqs` 直达路由始终保留一键重新开启入口）。 |
| `publicPortalEnabled` | `boolean` | `true` | **前台公开 FAQ 页面全局总开关**。关闭后后台仍可用 FAQ 沉淀内部知识，对外公开帮助页全部走兜底策略。 |
| `globalHubEnabled` | `boolean` | `true` | **跨站聚合入口（`/faq`）开关**。多客户独立站场景可一键关闭，防止不同客户在聚合页互见；关闭不影响各站点独立域名与单站路径。 |
| `disabledPortalAction` | `'not_found' \| 'redirect' \| 'maintenance'` | `'not_found'` | 平台级关闭前台时的统一兜底行为。 |
| `disabledRedirectUrl` | `string` | `''` | 兜底跳转目标 URL（仅允许 `http://` 或 `https://`）。 |
| `disabledRedirectStatus` | `301 \| 302` | `302` | 跳转状态码（默认 `302` 便于后续重新开放）。 |
| `cnameTarget` | `string` | 环境变量 `FAQ_CNAME_TARGET` | 后台 DNS 接入向导展示的 CNAME 目标域名（如 `faq-edge.yourcompany.com`）。 |
| `defaultThemeKey` | `string` | `'default'` | 新建站点默认绑定的 UI 主题标识。 |

#### B. 站点级配置（`sites.faq_config_json`）
| 分组 | 字段与默认值 | 作用与安全约束 |
| :--- | :--- | :--- |
| **模块与前台开关** | `faqEnabled` (`true`)、`portalEnabled` (`true`) | 站点独立控制是否启用 FAQ 自动沉淀与公开前台页面。 |
| **关闭兜底策略** | `disabledAction` (`'not_found'`)、`redirectUrl` (`''`)、`redirectStatus` (`302`)、`preservePathOnRedirect` (`false`) | 前台关闭时支持：① **301/302 自动跳转到客户指定的外部域名/帮助中心**（入库校验 + 运行时防自循环熔断）；② 返回 `404`（带 `X-Robots-Tag: noindex`）；③ 渲染品牌化维护页（`HTTP 503` + `noindex`）。 |
| **访问与域名策略** | `allowDefaultPathAccess` (`true`)、`forcePrimaryDomain` (`false`) | 绑定自定义域名后，可选择关闭 `/faq/site/:siteKey` 默认路径访问，或开启 `forcePrimaryDomain` 将副域名与默认路径自动 `301` 规范化跳转至主域名。 |
| **内容、SEO 与挂件** | `includeGlobalFaqs` (`true`)、`pageSize` (`12`)、`seoRobotsIndex` (`true`)、`embedWidget` (`true`) | 控制是否展示全局通用 FAQ、列表分页大小（6–50）、是否允许搜索引擎收录（影响 `<meta name="robots">` 与 `robots.txt`）、以及是否自动在 FAQ 前台挂载本站 AI 客服浮窗。 |
| **品牌白标与主题** | `portalTitle`、`portalSubtitle`、`logoUrl`、`faviconUrl`、`homeUrl`、`footerText`、`headerLinks`、`seoDescription`、`themeKey` (`'default'`)、`customCss` (`''`) | 自动注入模板实现零代码品牌定制；`themeKey` 绑定 CLI 发布的任意 UI 主题槽位；`customCss` 经安全消毒（拦截 `</style`、`<script`、`@import`、`expression(`、`javascript:`，上限 20KB）。 |

#### C. 决策优先级链（全入口统一）
所有页面渲染请求（自定义域名 / 系统路径）与公开数据接口均严格执行同一套决策函数 `resolvePortalAccess()`：
1. `platform.moduleEnabled === false` → 执行平台级 `disabledPortalAction`
2. `platform.publicPortalEnabled === false` → 执行平台级 `disabledPortalAction`
3. 访问跨站聚合入口 `/faq` 且 `platform.globalHubEnabled === false` → 执行平台级 `disabledPortalAction`
4. 目标站点 `status === 'paused'` 或 `faqEnabled === false` 或 `portalEnabled === false` → 执行站点级 `disabledAction`
5. 通过 `/faq/site/:siteKey/*` 访问但 `allowDefaultPathAccess === false`：若存在主域名且开启 `forcePrimaryDomain` 则 `301` 跳转主域对应路径，否则 `404`
6. 通过副域名或默认路径访问且开启 `forcePrimaryDomain`（且主域名与当前 Host 不同）→ `301` 跳转至主域名对应路径（保留 query 参数）
7. 详情页归属隔离：仅允许访问 `site_id === site.id` 或（`includeGlobalFaqs && site_id === null`）且 `status === 'published' && audience === 'public'` 的文档，严禁跨站越权！

---

## 3. 多站点自定义域名解析与网关安全隔离

### 3.1 Nginx 模板化分流（`infra/nginx/default.conf.template` + `docker-compose.yml`）
- 在 `docker-compose.yml` 的 `gateway` 服务中注入环境变量 `CONSOLE_HOST_REGEX`（默认 `^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$`，生产环境在 `.env` 配置实际后台域名如 `^(admin\.yourco\.com|127\.0\.0\.1)(:[0-9]+)?$`），挂载至 `/etc/nginx/templates/default.conf.template`（`nginx:1.27-alpine` 启动时自动渲染，无需手改 Nginx 配置）。
- 路由隔离矩阵：

| 请求路径 | 管理中台 Host (`$is_console_host = 1`) | 客户自定义 FAQ Host (`$is_console_host = 0`) |
| :--- | :--- | :--- |
| `/`、`/list`、`/category/*`、`/tag/*`、`/p/*`、`/sitemap.xml`、`/robots.txt`、`/llms.txt` | 管理中台 SPA（`try_files $uri $uri/ /index.html`） | `error_page 418 = @faq_portal` → `rewrite ^/(.*)$ /_portal/$1 break;` → NestJS FAQ 渲染引擎 |
| `/faq`、`/faq/*`、`/sitemap-faq.xml` | NestJS FAQ 渲染引擎（默认路径模式） | 同上走 `@faq_portal`（兼容 `/faq/p/:slug` → 301 `/p/:slug`） |
| `/faq-assets/<themeKey>/*` | Nginx 直接静态出图（`max-age=86400`，`release-meta.json` 不缓存） | Nginx 直接静态出图（同左） |
| `/widget/*` | Nginx 静态出图 + CORS | Nginx 静态出图 + CORS（支撑挂件挂载） |
| `/api/v1/widget/chat/stream` | 代理 API（**关闭缓冲 SSE**） | 代理 API（**关闭缓冲 SSE**，确保浮窗逐字流式对话） |
| `/api/v1/widget/*`、`/api/v1/public/*` | 代理 API | 代理 API（支撑客服对话、留电、FAQ 反馈与搜索） |
| 其余 `/api/*`、`/socket.io/`、`/prototype/`、`/_portal/`、`/release-meta.json` | 正常提供管理中台服务（`/_portal/` 禁止外部直访） | **一律返回 `404`**（彻底隔离管理后台与内部接口） |

### 3.2 DNS 解析核验与 HTTPS 证书支持
- **域名管理 API**：
  - `GET /api/v1/sites/:id/faq-domains`
  - `POST /api/v1/sites/:id/faq-domains`（RFC 1123 严格校验 + 禁止后台域名/IP/重复绑定；首个绑定域名默认设为主域）
  - `POST /api/v1/sites/:id/faq-domains/:domainId/verify`（调用 `node:dns/promises` 检查 CNAME 与 A 记录，对比 `cnameTarget` 更新 `verification_status` 与 `resolved_targets`）
  - `POST /api/v1/sites/:id/faq-domains/:domainId/set-primary`（事务切换唯一主域）
  - `DELETE /api/v1/sites/:id/faq-domains/:domainId`（删除并即时清理 Redis 缓存）
- **HTTPS 自动证书放行校验接口**：
  - `GET /api/v1/public/faq-domain/allow-tls?domain=<host>`：仅当域名存在于 `site_faq_domains` 且所属站点未删除时返回 `HTTP 200`，否则 `404`，供前置 Caddy `on_demand_tls.ask` 自动签发/续期客户独立域名 SSL 证书（后台同时提供 Caddyfile 与 Nginx SSL 两种配置模板一键复制）。

---

## 4. 前台三页标准体系与 `packages/faq-engine` 共享契约

### 4.1 三页 + 维护页 + SEO/GEO 完整路由矩阵

| 页面 | 自定义域名路径 | 系统默认路径 | 核心体验与数据模块 |
| :--- | :--- | :--- | :--- |
| **首页 (`home.hbs`)** | `/` | `/faq/site/:siteKey`<br>（聚合 `/faq`） | 品牌顶栏（Logo + 自定义导航 + 返回官网）→ Hero 搜索区（大搜索框 + 来自 `business_keywords` 的热门搜索词胶囊）→ **分类宫格**（自动聚合分类文章数与描述）→ **热门/精选 FAQ 卡片** → 底部“仍需帮助？”引导区（一键唤起本站 AI 客服浮窗） |
| **列表页 (`list.hbs`)** | `/list`<br>`/category/:category`<br>`/tag/:keyword` | `/faq/site/:siteKey/list`<br>`/faq/site/:siteKey/category/:category`<br>`/faq/site/:siteKey/tag/:keyword` | 面包屑 → 左侧/顶部多维筛选（全部分类计数、关键词标签云、搜索框、排序 `综合热门/最新更新/最有帮助`）→ 结构化 FAQ 列表卡片 → **服务端真分页**（`?page=1&pageSize=12` + `rel="prev/next"`） |
| **详情页 (`detail.hbs`)** | `/p/:slug`<br>（`/faq/p/:slug` 301 跳转） | `/faq/site/:siteKey/p/:slug`<br>（`/faq/p/:slug` 兼容） | 面包屑 → 标题与元信息栏 → **TL;DR 快速结论卡（GEO 直答）** → 双栏阅读区（左侧 Markdown 精排正文含 `h2/h3` 锚点与代码一键复制 + 右侧粘性 **TOC 目录**滚动高亮）→ 关键词标签 → 有用性反馈（👍/👎）→ 相关推荐 + 上/下一篇导航 + 底部客服引导 |
| **维护页 (`unavailable.hbs`)** | 任意路径（关闭选维护页） | 任意路径（关闭选维护页） | 品牌化暂未开放提示（返回官网按钮），返回 `HTTP 503` + `X-Robots-Tag: noindex` |
| **SEO / GEO** | `/sitemap.xml`<br>`/robots.txt`<br>`/llms.txt` | `/faq/site/:siteKey/sitemap.xml`<br>`/sitemap-faq.xml` | 严格按站隔离；绝对 URL 自动使用主域名；内置 `FAQPage` + `BreadcrumbList` 双重 Schema.org JSON-LD；`/llms.txt` 输出结构化问答目录供 AI 搜索引擎抓取 |

### 4.2 独立主题工程 `apps/faq-portal` 与共享引擎 `packages/faq-engine`

```text
packages/faq-engine/          # 共享沙箱模板引擎（供 api / faq-portal / cli 三端复用）
├── src/
│   ├── index.ts              # createSafeHandlebars()、renderThemePage()、sanitizeCustomCss()
│   ├── helpers.ts            # 统一 Helpers: eq/ne/gt/formatDate/urlencode/jsonLd/assetUrl/homeUrl/listUrl/detailUrl/categoryUrl/tagUrl
│   ├── validator.ts          # validateFaqThemeDir(): 入口检查 + 语法预编译 + 4 页冒烟试渲染校验
│   └── fixtures.ts           # 标准预览 & 冒烟校验 Fixture 数据

apps/faq-portal/              # 官方内置 FAQ 前台主题工程
├── package.json              # build:faq-portal（校验并打包默认主题至 dist/themes/default）
├── build.mjs
└── themes/
    └── default/
        ├── theme.json        # 主题元信息与 Design Tokens 声明
        ├── layout.hbs        # 公共 HTML 壳（Head / SEO / JSON-LD / CustomCSS / Header / {{{body}}} / Footer / Widget 脚本）
        ├── home.hbs          # 首页模板
        ├── list.hbs          # 列表页模板
        ├── detail.hbs        # 详情页模板
        ├── unavailable.hbs   # 维护页模板
        ├── partials/         # header.hbs, footer.hbs, faq-card.hbs, pagination.hbs
        └── assets/
            ├── portal.css    # 现代响应式样式表（绑定站点 --brand 主题色变量）
            └── portal.js     # TOC 滚动高亮、代码一键复制、有用性反馈、客服浮窗唤起
```

---

## 5. CLI & `omnidesk-admin` Skill v1.3.0 UI 改造闭环

### 5.1 扩展 `ReleasesController` 能力
- 支持 `target = 'console' | 'widget' | 'faq-portal'` 与可选 `themeKey`（默认 `'default'`，严格校验 `/^[a-z0-9][a-z0-9-]{0,47}$/`）；
- 磁盘路径：`/data/releases/faq-portal/<themeKey>/{current, FAQ-YYYYMMDD-NNN}`；MinIO 归档：`releases/faq-portal/<themeKey>/<releaseNo>.tar.gz`；
- 发版门禁：上传 `faq-portal` 包时自动调用 `packages/faq-engine` 的 `validateFaqThemeDir()` 执行必需文件检查、扩展名白名单、Handlebars 语法预编译与 **4 页冒烟试渲染**，任一项不通过直接拒绝发布；
- 原子切换与热失效：Phase 1 同步 `assets/`，Phase 2 原子替换 `.hbs` / `theme.json` / `release-meta.json`，事务更新 `(tenant_id, target, theme_key)` 激活记录后立即清空 `FaqPortalRenderService` 该主题的内存编译缓存；
- 新增 `GET /api/v1/releases/faq-portal/themes`（主题台账与绑定站点）与 `GET /api/v1/releases/faq-portal/export?theme=<key>[&releaseNo=...]`（供 CLI `pull` 拉取源码）。

### 5.2 新增 CLI 命令全集（`apps/cli` v1.3.0）

```bash
# 平台级 FAQ 模块与前台开关设置
omnidesk faqs config get [--json]
omnidesk faqs config set [--module-enabled true|false] [--hide-menu true|false] [--portal-enabled true|false] \
  [--global-hub true|false] [--disabled-action not_found|redirect|maintenance] \
  [--redirect-url "<url>"] [--redirect-status 301|302] [--cname-target "<host>"] [--default-theme "<key>"] [--json]

# 单站点 FAQ 前台配置与跳转策略
omnidesk sites faq-config get <siteId> [--json]
omnidesk sites faq-config set <siteId> [--faq-enabled true|false] [--portal-enabled true|false] \
  [--disabled-action not_found|redirect|maintenance] [--redirect-url "<url>"] [--redirect-status 301|302] \
  [--preserve-path true|false] [--allow-default-path true|false] [--force-primary true|false] \
  [--include-global true|false] [--embed-widget true|false] [--seo-index true|false] \
  [--theme "<themeKey>"] [--portal-title "<标题>"] [--portal-subtitle "<副标题>"] [--home-url "<官网>"] [--json]

# 站点自定义域名绑定与 DNS 检测
omnidesk sites domains list <siteId> [--json]
omnidesk sites domains add <siteId> --domain "<help.brand.com>" [--primary true|false] [--protocol https|http] [--json]
omnidesk sites domains verify <siteId> <domainId> [--json]
omnidesk sites domains set-primary <siteId> <domainId> [--json]
omnidesk sites domains delete <siteId> <domainId> [--json]

# FAQ 前台 UI 主题拉取、本地热预览、零停机发版与秒级回滚（支持无仓库远程改造！）
omnidesk faq-portal themes [--json]
omnidesk faq-portal pull [--theme default] [--release <releaseNo>] --out ./faq-ui-work [--json]
omnidesk faq-portal preview --dir ./faq-ui-work [--site <siteId|siteKey>] [--port 4175] [--mock]
omnidesk web build --target faq-portal [--theme default] [--dir ./faq-ui-work] [--json]
omnidesk web deploy --target faq-portal [--theme default] [--dir ./faq-ui-work] --note "<说明>" [--dry-run] [--json]
omnidesk web releases --target faq-portal [--theme default] [--json]
omnidesk web rollback <releaseNo> --target faq-portal [--theme default] [--json]
```

### 5.3 Skill 安装包升级（`omnidesk-admin` v1.2.0 → v1.3.0）
同步更新 [cli.controller.ts](../apps/api/src/modules/cli.controller.ts) 动态打包器与仓库 `skills/omnidesk-admin/`：
- 更新 `SKILL.md` 与 `references/command-reference.md` 纳入全部 FAQ 配置、域名管理与 `faq-portal` 命令；
- 新增专项指南 `references/faq-portal-ui-workflow.md`：完整文档化 **三页模板数据字典（`site`、`home`、`list`、`detail`、`seo`、`pagination`）、必保留的 SEO/GEO 区块、可用 Helpers、CSS 变量体系，以及「拉取 → 改造 → 本地预览 → `--dry-run` 预检 → 零停机发布 → 绑定站点 → 线上验收 → 异常回滚」标准 SOP**。

---

## 6. 管理后台（`apps/console`）界面升级设计

1. **「FAQ 中心 (`/faqs`)」**：
   - 将顶部「自动化策略」升级为 **「模块与策略设置」** 弹窗（双 Tab：`模块总控与前台策略` / `AI 自动沉淀策略`）。
   - 模块总开关关闭时顶部显示温和状态横幅与「一键重新启用」按钮。
2. **「站点接入 (`/sites`)」**：
   - 新增第 5 个 Tab：**`FAQ 前台与域名`**（紧跟 `嵌入代码 / 外观与域名 / 角色与留电策略 / 主动触达`）：
     - **区块 1 · 开关与关闭兜底**：本站 FAQ 开关、前台页面开关；关闭时动作单选（外部域名跳转 URL + 301/302 + 路径透传 / 404 / 维护页）。
     - **区块 2 · 独立域名绑定与解析向导**：已绑定域名列表（主域名徽章 + DNS 状态徽章）、添加域名表单、CNAME 记录值一键复制、一键「检测 DNS 解析」、设为「主域名」、开关「允许默认路径访问 / 强制 301 跳转主域」、可折叠 Caddy/Nginx HTTPS 反代配置一键复制。
     - **区块 3 · 品牌外观、SEO 与 UI 主题**：白标标题/副标题/Logo/返回官网链接/自定义顶部导航/页脚、包含全局 FAQ、搜索引擎收录开关、自动挂载 AI 客服浮窗开关、**绑定 UI 主题下拉框**、首页/列表页/详情页一键直达链接，以及「复制 AI 改造该站点 FAQ UI 提示词」按钮。
3. **「CLI 发布 (`/cli`)」**：
   - 「前端发布与回滚」Tab 新增第 3 个发布目标：**`FAQ 前台主题 (faq-portal)`**（支持按 `themeKey` 筛选主题、查看绑定站点、一键秒级回滚）。
   - 「Skill 包安装与向导」Tab 升级至 `v1.3.0`，增加「通过 CLI 改造 FAQ 前台 UI」一键复制 Prompt。
4. **「侧边栏 (`Layout.tsx`)」**：
   - 从 `overview.moduleFlags` 无闪烁联动 `moduleEnabled && hideMenuWhenDisabled`；
   - 「帮助中心」外链智能指向当前聚焦站点已绑定的主域名（若存在），否则指向 `/faq/site/:siteKey` 或 `/faq`。

---

## 7. 分阶段实施计划与端到端验收清单

确认后按以下 **5 个阶段** 落地，并同步把本终版方案归档至 `docs/09-FAQ前台多站点域名绑定与CLI主题化迭代方案.md`：

| 阶段 | 核心工作内容 | 交付与校验点 |
| :--- | :--- | :--- |
| **Phase 1：共享引擎与数据基座** | 创建 `packages/faq-engine`；新增迁移 `008_faq_portal_and_domains.sql`；升级 `faq-markdown.ts` 支持 TOC 锚点与代码语言标注；实现平台级 & 站点级 FAQ 配置归一化、防自循环与安全校验、站点域名 CRUD + DNS 解析检测、Redis 缓存失效。 | 迁移成功执行、`faq-engine` 单测/试渲染通过、配置与域名 API 可调 |
| **Phase 2：独立主题工程与 SSR 渲染服务** | 创建 `apps/faq-portal` 及高颜值 `default` 主题（`layout/home/list/detail/unavailable.hbs` + `partials/` + `portal.css/js`）；实现 `FaqPortalRenderService`、`FaqPublicController`（支持 `/_portal/*` 自定义域名与 `/faq/*` 默认路径双模式）、`sitemap.xml` / `robots.txt` / `llms.txt`、`allow-tls` 与 `portal-preview-data`；补齐 `conversations` 自动沉淀与公开 API 的两级开关校验。 | 首页/列表页/详情页/维护页全量 SSR 渲染通过、SEO JSON-LD 与 TOC 验证通过 |
| **Phase 3：热发布升级与 Nginx Host 分流** | 升级 `ReleasesController` 支持 `faq-portal`、`themeKey` 隔离锁与激活态、模板契约+试渲染发版门禁、`themes` 与 `export` 接口、发版/回滚自动清缓存；更新 `infra/nginx/default.conf.template` 与 `docker-compose.yml`（含 SSE 无缓冲放行与后台安全隔离）。 | 模拟自定义 Host 命中对应站点、后台路径在客户域名返回 404、热发版与回滚即时生效 |
| **Phase 4：管理中台 UI 升级** | 更新 `apps/console` 的 `api.ts`、`Layout.tsx`、`FaqsPage.tsx`、`SitesPage.tsx`（新增「FAQ 前台与域名」Tab）、`CliReleasePage.tsx`（新增 `faq-portal` 发布目标与 Skill v1.3.0 展示）。 | 中台全流程可配置、零闪烁、前端 `typecheck` & `build` 通过 |
| **Phase 5：CLI、Skill v1.3.0 与全链路验收** | 升级 `apps/cli` 新增全部子命令（含零依赖 `preview` 与 `pull`）并验证 esbuild 单文件打包；升级 `cli.controller.ts` 与 `skills/omnidesk-admin` 至 v1.3.0（含 `faq-portal-ui-workflow.md`）；执行全量 `npm run typecheck && npm run build` 与 4 组端到端联调验收。 | 开关/跳转/防循环、多站自定义 Host 隔离、三页 SEO/GEO、CLI `pull→改UI→dry-run→deploy→rollback` 全链路实测通过 |

### 端到端验收标准
1. **两级开关 & 跳转验收**：关闭站点前台并设为 302 跳转外链 → 访问自定义域名与默认路径均 302 跳转（且拦截自循环配置）；关闭平台级 FAQ 模块 → 自动沉淀停止、公开页与 `/api/v1/public/faqs` 受控拦截、历史数据零丢失。
2. **多站自定义 Host 安全隔离验收**：用 `Host: help.site-a.test` 与 `Host: faq.site-b.test` 分别访问网关 → 各自渲染对应站点的首页/列表页/详情页/`sitemap.xml`/`robots.txt`/`llms.txt`；在 A 站域名访问 B 站专属 FAQ 返回 404；在客户域名访问 `/login` 或管理 API 返回 404；挂件 SSE 流式对话正常。
3. **三页体验与 SEO/GEO 验收**：首页分类聚合与热门关键词、列表页多维筛选与真实分页、详情页 TL;DR / TOC 锚点 / 代码一键复制 / 有用性反馈 / 相关推荐 / 客服浮窗挂载、`FAQPage` + `BreadcrumbList` JSON-LD 全部实测无误。
4. **CLI & Skill UI 改造闭环验收**：`omnidesk faq-portal pull` → 修改 `home.hbs` / `portal.css` → 故意引入语法错误验证 `--dry-run` 拦截 → 修正后 `web deploy --target faq-portal --theme custom-demo` 零停机上线 → 绑定站点即时生效 → `web rollback` 秒级切回且不影响 `default` 主题。
