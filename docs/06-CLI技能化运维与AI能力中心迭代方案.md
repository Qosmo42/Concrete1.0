# 猎看Agent客服系统（AIChat）最终迭代方案：CLI 技能化运维与 AI 能力中心升级

> 文档版本：v2.0（Review 完善终版）  
> 适用项目：猎看Agent客服系统 / AIChat（`AI客服系统`）  
> 基线版本：`v0.2.0`（NestJS 11 + FastAPI + React 19 + PostgreSQL 16 `pgvector` + Redis 7 + MinIO + Nginx）

---

## 0. 本轮 Review 发现与补全清单（v1.0 → v2.0）

在对初版方案结合当前代码库（`apps/api`、`apps/ai-engine`、`apps/console`、`infra/`、`docker-compose.yml`）进行逐层架构、安全与运维 Review 后，识别并补齐了 **9 项关键遗漏与工程隐患**：

| 序号 | Review 发现的问题 | 终版完善方案 |
| :---: | :--- | :--- |
| **1** | **数据库迁移陷阱**：`docker-entrypoint-initdb.d` 仅在空卷首次启动执行，已有环境不会跑 `02-*.sql` | 新增幂等 SQL 迁移器（`schema_migrations` 表 + `apps/api/src/db/migrations.ts` + `npm run db:migrate`），API 启动自动执行 |
| **2** | **macOS 宿主机 vs Docker Nginx 软链失效**：`api` 本地运行在 macOS、Nginx 运行在 Linux 容器，绝对路径软链与 `mv -Tf` 均不兼容 | 发布切换强制使用**相对路径软链** + Node.js POSIX `fs.symlink` + `fs.rename` 跨平台原子替换，无需 `nginx -s reload` |
| **3** | **Nginx 安全暴露与缓存/上传限制**：`/ai-engine/` 当前直接对公网暴露；默认 `client_max_body_size=1m` 会拦断发版包与文档上传；SPA `index.html` 无 `no-cache` 会导致发版/回滚后旧缓存白屏 | 收口 Nginx 仅暴露 `/ai-engine/health`；`ai-engine` 内部接口强制 `X-Internal-Token`；发版与文档上传放开至 `60m`/`25m`；`index.html` 与 `release-meta.json` 强制 `no-store`，`/assets/*` 长期不可变缓存 |
| **4** | **长耗时 AI 任务 HTTP 超时**：全库 `reindex`、批量会话分析、长文档/多日会话 FAQ 挖掘耗时 30s–5min，同步请求必超时 | 新增轻量异步任务体系（`async_jobs` 表 + Redis/进程队列 + `GET /api/v1/jobs/:id` + Socket.IO 进度推送 + CLI `--wait` 轮询） |
| **5** | **pgvector 固定维度限制**：`pgvector` HNSW 索引要求固定维度（`vector(1536)`），无法直接对动态维度建 HNSW | 明确统一 `vector(1536)` 维度适配规范：优先透传 `dimensions=1536`；低于 1536 维先 L2 归一化再零填充（严格保余弦相似度）；检索强制 `WHERE embedding_model = $current` 隔离跨模型向量 |
| **6** | **历史会话挖掘 FAQ 的 PII 泄露风险**：人工对话含客户手机号、邮箱、订单号、测试密钥，直接喂给 FAQ 生成会泄露到公开知识库 | 新增**前置 PII 脱敏清洗器** + 强制草稿审核门禁（`draft` 不可自动公开），支持配置外发外部 LLM 前的敏感信息脱敏策略 |
| **7** | **AI 费用失控与 SSRF 风险**：公开 Widget 遭遇刷量或错误配置内网地址可能导致账单爆表或内网探测 | 增加租户/场景级日 Token 预算熔断与每分钟并发限额；AI `base_url` 与爬虫 URL 增加 SSRF 校验（本地 Ollama/vLLM 需显式开启 `ALLOW_PRIVATE_AI_ENDPOINTS`） |
| **8** | **Socket.IO 未鉴权 & 接口权限边界不清晰**：当前 `RealtimeGateway` 对所有人广播会话变更 | 明确公开路由 / 管理员路由 / CLI Scope 权限矩阵；管理端 Socket.IO 强制鉴权并隔离访客房间 |
| **9** | **多环境误发版与版本漂移**：管理员常同时维护本地/测试/生产多套环境，单凭据易误发版；服务端升级后旧 Skill 可能参数不兼容 | `~/.omnidesk/credentials.json` 支持多 Profile（`--profile local\|prod`）；发版增加 `--dry-run` 与脏工作区提示；`auth status` 自动检查 `minCompatibleCliVersion`；首期同步将 `apps/widget` 最小工程化纳入热发版 |

---

## 1. 迭代目标与现状诊断

本次迭代聚焦两大平台级能力升级，使猎看Agent客服系统（AIChat）成为**可由管理员与 AI Agent 通过 CLI 技能全量运维与迭代页面、且具备生产级多模型 AI 闭环能力**的企业级客服中台：

1. **能力一：CLI 技能化运维与页面线上迭代（CLI-as-a-Skill）**
   - 将全量后台管理与前端发版能力封装为独立 CLI（`omnidesk`）与标准 Agent Skill（`omnidesk-admin`）；
   - 管理员可在后台「CLI 与发布中心（`/cli`）」一键下载打包好的 Skill（内置零依赖单文件 CLI 与实例配置模板），本地安装并完成设备配对审批后，即可通过 CLI（或 Codex / Claude Code / Antigravity 加载 Skill）管理全站业务，并实现本地页面修改 → 校验构建 → 零停机发版 → 秒级回滚。
2. **能力二：AI API 统一配置与全链路 AI 能力接入（Unified AI Runtime）**
   - 后台提供多供应商 AI API 配置（AES-256-GCM 加密存储、自动拉取模型、连通性探活）、7 大场景化模型路由（主/备模型自动故障切换 + 站点级覆写）及 Token/成本计量与预算熔断；
   - 彻底打通 **知识库向量化与真 Hybrid RAG**、**AI 多轮回答与动态 AOP 编排**、**会话自动分析/质检/知识缺口挖掘**、**AI 自动生成与审核发布 FAQ** 四大业务闭环。

### 1.1 当前代码库（v0.2.0）差距盘点

| 模块 | 当前基线状态 | 本次迭代补齐目标 |
| :--- | :--- | :--- |
| **鉴权与审计** | `/api/v1/*` 与 Socket.IO 均无鉴权；无管理员表、无设备令牌、无审计日志 | 管理员登录（`scrypt` + JWT/Cookie）、CLI 设备令牌（`SHA-256` 哈希 + Scopes）、Socket.IO 鉴权、全量审计日志 |
| **CLI 与 Skill 分发** | 仓库无 CLI；后台无 Skill 打包下载与设备审批页 | 新增 `apps/cli`、`esbuild` 单文件打包、后台动态注参生成 Skill Zip、`/cli` 设备审批与发版中心 |
| **前端页面迭代** | Nginx 静态挂载 `./apps/console/dist:ro`；`apps/widget` 为空目录 | 共享发布卷 + 相对路径原子软链 + MinIO 冷备 + 秒级回滚；同步支持 `console` 与 `widget`（迁移包装 `omnidesk-embed.js`） |
| **AI API 配置** | `apps/ai-engine/app/main.py` 仅读 `.env` 单一 `LLM_API_KEY`；`model_policy_json` 仅存文案 | `ai_providers`（加密落库）+ `ai_scene_routes`（支持站点覆写与主备切换）+ 热失效缓存 + `ai_usage_logs` + 预算熔断 |
| **知识库与检索** | `knowledge_chunks.embedding` 为空；检索仅靠 `ts_rank` + `pg_trgm`；仅支持文本粘贴 | 支持 MD/TXT/PDF/DOCX 上传解析、自动 Embedding（`1536` 维规范适配）、异步 `reindex`、`pgvector + BM25 + Trgm` RRF 融合 + 可选 Rerank |
| **AI 回答与 Copilot** | 订单/账单/留资为硬编码 `if/elif`；LLM 仅做单轮兜底 | 多轮上下文 + 动态读取 `procedures` / `connectors` + 两阶段路由（`intent_router` → `chat_reply`）+ Supervisor 确定性护栏 + 增强 Copilot |
| **自动分析与质检** | `resolve` 仅写入写死的 `95.0 / 96.0` 假分；看板含硬编码基数 | 真实 AI 自动分析（摘要、意图、标签、情绪、多维质检分、知识缺口）+ 异步批量补跑 + `/analytics` 分析页 + 仪表盘真实化 |
| **FAQ 自动生成** | 尚无 FAQ 候选池、挖掘与审核发布流 | 文档提炼 + 历史会话/缺口挖掘（前置 PII 脱敏）→ 向量去重提示 → `faq_candidates` 审核池 → 一键发布并向量化入库 |

---

## 2. 总体架构与关键数据流

```mermaid
flowchart TB
    subgraph Local["管理员本地 / AI Agent 工作台"]
        Skill["omnidesk-admin Skill\n(SKILL.md + references + scripts)"]
        CLI["omnidesk CLI\n(~/.omnidesk/credentials.json, 0600, 多Profile)"]
        Code["本地前端代码\n(apps/console & apps/widget)"]
        Skill --> CLI
        Code -->|"typecheck + build + sha256 + deploy"| CLI
    end

    subgraph Edge["边缘网关 (Nginx 1.27)"]
        Nginx["omnidesk-gateway\n/ -> /data/releases/console/current (no-store index)\n/widget/ -> /data/releases/widget/current\n/api/ -> NestJS :3100 (upload 60m)\n/socket.io/ -> NestJS :3100 (auth)"]
    end

    subgraph API["核心业务网关 (apps/api - NestJS 11)"]
        Auth["AuthGuard / ScopeGuard / AuditInterceptor"]
        Biz["Sites / Inbox / KB / FAQ / Analytics"]
        CliRel["CliModule (配对/设备/Skill打包)\nReleasesModule (校验/归档/原子切换/回滚)"]
        AiCfg["AiProvidersModule (AES-GCM/探活/路由/计量)\nJobsModule (异步长任务状态机)"]
    end

    subgraph Engine["统一 AI 运行时 (apps/ai-engine - FastAPI, 仅内网 + X-Internal-Token)"]
        Gateway["ProviderGateway\n(OpenAI-Compat / Anthropic / Gemini + Fallback + 预算检查)"]
        RAG["DocParser + Embedder(1536规范) + Hybrid RRF + Rerank"]
        Agent["Multi-turn Chat Agent + Dynamic AOP + Supervisor + Copilot"]
        Insight["Auto QA Analyzer + PII Scrubber + FAQ Generator/Miner"]
        Gateway --> RAG
        Gateway --> Agent
        Gateway --> Insight
    end

    subgraph Infra["基础设施层"]
        PG[("PostgreSQL 16\npgvector(1536) + pg_trgm + migrations")]
        Redis[("Redis 7\n限流 / 缓存失效 / 吊销黑名单 / 队列")]
        MinIO[("MinIO S3\n知识原件 / 发布包冷备")]
        Vol[("共享发布卷 ./data/releases\n(相对路径原子软链)")]
    end

    CLI -->|"HTTPS + Bearer omd_dev_xxx"| Nginx
    Nginx --> API
    CliRel --> MinIO
    CliRel --> Vol
    Vol -.->|"只读挂载"| Nginx
    API --> PG
    API --> Redis
    API --> MinIO
    API -->|"X-Internal-Token"| Engine
    Engine --> PG
    Engine -->|"HTTPS (SSRF校验)"| ExtLLM["外部 / 私有 AI APIs\nOpenAI / DeepSeek / 通义 / 智谱 / Claude / Gemini / Ollama"]
```

---

## 3. 能力一详细设计：CLI 技能化运维与页面迭代

### 3.1 管理员端到端工作流

1. **下载 Skill 包**：管理员登录后台进入「CLI 与发布中心（`/cli`）」，点击「下载 Skill 安装包（`.zip`）」或复制附带版本号与校验值的安装引导。后端实时注入当前实例的 `serverUrl`、`webUrl`、`skillVersion` 并签名校验清单（`CHECKSUMS.sha256`）。
2. **本地一键部署安装**：
   - 运行 `scripts/install.sh`（macOS / Linux，支持 `--target agents|claude|codex|all`，免 `sudo` 安装到 `~/.local/bin/omnidesk`）或 `scripts/install.ps1`（Windows）；
   - 将 Skill 目录复制到 AI 客户端技能目录（默认 `~/.agents/skills/omnidesk-admin/`，并可软链至 `~/.claude/skills/`、`~/.codex/skills/`），同时注册 `omnidesk` 全局命令。
3. **多环境设备配对与后台审批**：
   - 终端执行：
     ```bash
     omnidesk auth login \
       --profile prod \
       --server https://desk.example.com \
       --web-url https://desk.example.com \
       --name "Admin-MacBook" \
       --scopes "read,ops:write,web:deploy"
     ```
   - 服务端生成 10 分钟有效的配对短码（如 `OMD-7K4P`）与一次性 `pollSecret`，返回审批链接 `https://desk.example.com/cli?code=OMD-7K4P`；
   - 管理员在浏览器核对设备名、来源 IP 与申请权限域后点击「批准授权」；
   - CLI 拉取永久令牌（前缀 `omd_dev_`，服务端仅存 `SHA-256` 哈希），写入 `~/.omnidesk/credentials.json`（强制权限 `0600`，按 `profile` 分组存储，默认使用 `defaultProfile`）。
4. **系统运维与版本兼容校验**：
   - 每次 `omnidesk auth status --json` 同时核验服务端 `minCompatibleCliVersion`，若 CLI 过旧则明确提示重新下载 Skill 包；
   - 所有命令输出均支持 `--json`，便于 AI Agent 无歧义解析与串联执行。
5. **本地页面迭代与零停机上线**：
   - 在项目仓库修改 `apps/console` 或 `apps/widget` 后，先执行 `omnidesk web deploy --dry-run` 预检，再执行 `omnidesk web deploy --target console --note "优化工作台排版" --json`；
   - 出现任何异常，浏览器或纯终端执行 `omnidesk web rollback <releaseNo>` 秒级切回上一稳定版本。

### 3.2 Skill 压缩包标准结构

```text
omnidesk-admin/
├── SKILL.md                             # 技能定义、触发边界、凭据保护红线、标准命令路由
├── references/
│   ├── command-reference.md             # 全量 CLI 命令、参数、退出码与 JSON Schema 速查
│   └── web-iteration-workflow.md        # 页面修改 -> typecheck -> dry-run -> deploy -> 验证 -> 回滚 SOP
├── scripts/
│   ├── install.sh                       # macOS / Linux 免 sudo 安装 Skill + omnidesk 命令
│   └── install.ps1                      # Windows PowerShell 安装脚本
├── cli/
│   └── omnidesk.mjs                     # esbuild 单文件可执行 CLI（仅依赖 Node >= 20，零 npm 依赖）
├── config.template.json                 # 下载时动态注入 { serverUrl, webUrl, skillVersion, minApiVersion, generatedAt }
└── CHECKSUMS.sha256                     # 包内核心文件 SHA-256 完整性校验清单
```

> **开发态与分发态同源**：仓库内新增 `apps/cli` TypeScript 子包，日常开发可直接 `npm run cli -- ...`；构建阶段通过 `esbuild` 编译输出单一 `apps/cli/dist/omnidesk.mjs`，后端 `CliModule` 打包 Skill 时直接将该产物装入压缩包，彻底消除双份维护。

### 3.3 CLI 全量命令体系与通用约定

- **全局参数**：`--json`、`--profile <name>`、`--server <url>`、`--yes`（非交互确认危险操作）、`--wait`（阻塞轮询异步任务直至完成）。
- **标准退出码**：`0` 成功、`2` 参数校验失败、`3` 未登录/令牌已吊销（401）、`4` 权限不足（403）、`5` 服务端或网络错误、`6` 校验/构建失败。

| 命令域 | 子命令 | 所需 Scope |
| :--- | :--- | :--- |
| **认证与设备** | `auth login / status / profiles / use <profile> / logout` | 无 / 自身令牌 |
| **设备管理** | `auth devices`、`auth revoke <deviceId>` | `auth:admin` |
| **健康与总览** | `health`、`dashboard [--range 7d\|30d]` | `read` |
| **站点管理** | `sites list / get <id>`<br>`sites create / update <id> / rotate-secret <id> / delete <id>` | `read`<br>`ops:write` |
| **会话与协同** | `conversations list / get <id>`<br>`conversations reply / note / takeover / handback / resolve / copilot / analyze <id>` | `read`<br>`ops:write` |
| **知识库** | `knowledge list / get <id> / search <q>`<br>`knowledge create / upload <file> / sync <id> / reindex [--source <id>] [--wait] / delete <id>` | `read`<br>`ops:write` |
| **FAQ 管理** | `faq list [--status draft\|approved\|published]`<br>`faq generate --source <id> [--wait] / mine --days 7 [--wait] / update <id> / approve <id> / reject <id> / publish <id> / delete <id>` | `read`<br>`ops:write` |
| **AI 能力配置** | `ai providers list / get <id> / routes get / policy get / usage [--range 7d]`<br>`ai providers create / update <id> / fetch-models <id> / test <id> / delete <id>`<br>`ai routes set --scene <scene> --provider <id> --model <m> [--fallback-provider <id> --fallback-model <m>] [--site <id>]`<br>`ai policy set` | `read`<br>`ops:write` |
| **AOP 与连接器** | `procedures list / create / update / toggle / delete`<br>`connectors list / create / test / delete` | `read` / `ops:write` |
| **质检与洞察** | `qa list / summary / gaps`、`qa run [--limit 50] [--wait]` | `read` / `ops:write` |
| **异步任务** | `jobs list / get <jobId> / watch <jobId>` | `read` |
| **页面迭代发版** | `web releases [--target console\|widget]`、`web current`<br>`web build [--target console\|widget]`<br>`web deploy [--target console\|widget] --note "<说明>" [--dry-run] [--skip-build] [--force-dirty]`<br>`web rollback <releaseNo> [--target console\|widget]` | `read`<br>本地<br>`web:deploy`<br>`web:deploy` |
| **审计日志** | `audit list [--action <type>] [--actor <id>] [--limit 50]` | `read` |

### 3.4 前端页面线上迭代与零停机发布机制（含跨平台与缓存细节）

1. **双目标支持（`console` + `widget`）**：
   - `console`：构建 `apps/console`（React 19 + Vite 6），产出至 `/data/releases/console/<releaseNo>/`；
   - `widget`：将现有 [omnidesk-embed.js](../prototype/omnidesk-embed.js) 工程化迁入 `apps/widget`（Vite Library / IIFE 模式），构建产出 `omnidesk.js` 与 `release-meta.json` 至 `/data/releases/widget/<releaseNo>/`，宿主官网通过 `<script async src="https://<domain>/widget/omnidesk.js" ...>` 加载并同样享受版本化热更新与回滚。
2. **本地构建与预检**：
   - 校验处于 AIChat 仓库目录；若 `git status --porcelain` 非空，默认警告提示（非交互模式下可传 `--force-dirty`）；
   - 执行 `typecheck` + `build`；校验必选入口文件（`console` 需含 `index.html`，`widget` 需含 `omnidesk.js`）；
   - 递归扫描产物，拒绝任何软链与非法后缀，计算所有文件与整包 `SHA-256`，生成 `release-meta.json`（含 `target`, `gitCommit`, `gitDirty`, `note`, `fileCount`, `totalBytes`, `sha256`, `builtAt`）；
   - 若带 `--dry-run`，输出校验报告后直接退出；否则打 `.tar.gz` 上传至 `POST /api/v1/releases/deploy`。
3. **服务端校验、归档与跨平台原子切换**：
   - 校验整包 `SHA-256`、文件数上限（≤ 2000）、大小上限（≤ 50MB）、禁止任何 `..` / 绝对路径 / 软链条目（防 Zip-Slip）、校验静态资产后缀白名单；
   - 分配唯一发布号 `WEB-YYYYMMDD-NNN`（或 `WIDGET-YYYYMMDD-NNN`），写入最终版 `release-meta.json`；
   - 将原始 `.tar.gz` 持久化上传至 MinIO `s3://omnidesk-assets/releases/<target>/<releaseNo>.tar.gz`；
   - 解压到共享目录 `./data/releases/<target>/<releaseNo>/`；
   - **跨平台 POSIX 原子切换（解决 macOS 宿主机与 Linux Docker 兼容问题）**：
     - 创建**相对路径**临时软链：`fs.symlinkSync(releaseNo, path.join(targetDir, `.current.${Date.now()}.tmp`))`；
     - 原子替换：`fs.renameSync(tmpLink, path.join(targetDir, 'current'))`；
     - 因为指向相对目录名 `<releaseNo>`，宿主机 macOS 与容器内 Linux `/data/releases/<target>/current` 完全一致解析，**无需重启或 reload Nginx**！
   - 保留磁盘最近 10 个版本目录（超出自动清理旧目录，但 MinIO 永久保留；若回滚更老版本则自动从 MinIO 拉回解压再切换）。
4. **Nginx 缓存与网关改造（`infra/nginx/default.conf` + `docker-compose.yml`）**：
   - `docker-compose.yml`：`gateway` 挂载 `./data/releases:/data/releases:ro`，首次启动由初始化脚本将默认构建产物初始化为 `WEB-INIT-000` 并建立 `current -> WEB-INIT-000`；
   - **严格分级缓存**（防止浏览器缓存旧 `index.html` 引发白屏）：
     - `location = /index.html` 与 `location = /release-meta.json`：`add_header Cache-Control "no-cache, no-store, must-revalidate" always;`
     - `location /assets/`：`add_header Cache-Control "public, max-age=31536000, immutable" always;`
     - `location /widget/`：指向 `/data/releases/widget/current/`，`omnidesk.js` 设置 `Cache-Control "public, max-age=300, must-revalidate"`；
   - **上传体积放开**：`/api/v1/releases/deploy` 设置 `client_max_body_size 60m;`，`/api/v1/knowledge/sources/upload` 设置 `client_max_body_size 25m;`；
   - **内网隔离收口**：移除 Nginx 公开转发整个 `/ai-engine/` 的规则，仅保留健康检查或全部经由 NestJS `/api/` 统一代理鉴权。
5. **发版后自动核验**：CLI 收到服务端返回后，自动请求线上 `GET /release-meta.json`（带防缓存参数）比对 `releaseNo` 与 `sha256`，确认线上真实生效后才返回成功。

### 3.5 安全鉴权与接口权限矩阵

| 路由类别 | 代表接口 | 鉴权方式 |
| :--- | :--- | :--- |
| **公开访客与探测** | `GET /api/health`、`GET /release-meta.json`、`GET /api/v1/widget/bootstrap`、`POST /api/v1/widget/chat` | 免登录（Redis 滑动窗口限流 + 站点白名单 / HMAC 验签） |
| **登录与配对入口** | `POST /api/v1/auth/login`、`POST /api/v1/cli/pair/start`、`POST /api/v1/cli/pair/poll` | 免登录（严格 IP 限流：`10 req / min`，`poll` 校验 `pollSecret`） |
| **管理端 Web & Socket** | 所有 `/api/v1/*` 管理接口、`/api/v1/cli/skill-package`、Socket.IO 管理命名空间 | 管理员 HttpOnly Cookie / Bearer JWT（生产强制开启；仅 `NODE_ENV=development` 允许 `AUTH_DEV_BYPASS=true` 方便本地联调） |
| **CLI 设备接口** | 同管理端 API（按路由标注 `@RequireScopes(...)`） | `Authorization: Bearer omd_dev_xxx`（SHA-256 查库 + Redis 吊销黑名单 + Scope 校验） |
| **内部 AI Engine** | `http://127.0.0.1:8100/v1/*` | 仅内网监听 + 强制校验 `X-Internal-Token` |
| **Swagger 文档** | `/api/docs` | 通过 `SWAGGER_ENABLED` 控制（本地默认开启，生产默认关闭或需管理员登录） |

---

## 4. 能力二详细设计：AI API 统一配置与全链路 AI 能力

### 4.1 多供应商 AI API 配置与安全治理

后台「AI 模型与接口（`/ai-providers`）」支持多供应商统一接入、热切换与可观测：

1. **原生兼容三大协议**（`apps/ai-engine` 基于 `httpx` 实现轻量 `ProviderGateway`，零重型 SDK 依赖）：
   - `openai_compatible`：覆盖 OpenAI、DeepSeek、通义千问 DashScope、智谱 GLM、Moonshot/Kimi、硅基流动、OneAPI / NewAPI 中转站、Azure 兼容网关、本地 Ollama / vLLM；
   - `anthropic`：原生 Claude Messages API（`x-api-key` + `anthropic-version`）；
   - `gemini`：原生 Google Gemini `generateContent` / `embedContent` API。
2. **密钥安全与加密存储**：
   - 所有 `api_key` 与 `extra_headers` 中的敏感值在 NestJS 侧通过 **AES-256-GCM**（密钥取自环境变量 `APP_MASTER_KEY`，随机 12 字节 IV + AuthTag）加密后写入 `ai_providers.api_key_enc`；
   - API 响应永久仅返回脱敏掩码 `api_key_masked`（如 `sk-pr****8f2a`），更新配置时若前端未改动掩码则保留原密文；
   - NestJS 与 FastAPI 共享 `APP_MASTER_KEY`，FastAPI 直接从 PostgreSQL 读取并解密后在内存短 TTL 缓存（30s），**明文密钥永不通过 HTTP 请求体在服务间传递，永不打印日志**；配置变更时 NestJS 立即调用 `POST /v1/runtime/cache/invalidate` + Redis Pub/Sub 触发秒级热刷新。
3. **SSRF 防护与探活**：
   - 保存与探活前校验 `base_url` 合法性：仅允许 `http`/`https`，默认拒绝回环/内网/云元数据网段（`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, `::1` 等）；若企业使用内网私有 Ollama / vLLM，由运维在服务端环境变量显式配置 `ALLOW_PRIVATE_AI_ENDPOINTS=true`（或内网域名白名单）；
   - 提供「拉取模型列表（`GET /models`）」与「测试连通性（发送极简测试请求，返回真实响应、毫秒级延迟与错误诊断）」。
4. **成本控制与预算熔断**：
   - 支持配置租户级「每日最大 Token 限额」与「单分钟调用并发上限」（Redis 计数）；触发预算阈值时记录告警并按策略切换至低成本备用模型或确定性降级，防止异常刷量造成账单失控。

### 4.2 7 大场景化模型路由（支持主备容灾 + 站点覆写）

通过 `ai_scene_routes` 表（唯一键 `(tenant_id, COALESCE(site_id, '00000000-...'), scene)`）实现场景解耦与按需精细调优：

| 场景 (`scene`) | 业务职责 | 参数与容灾能力 |
| :--- | :--- | :--- |
| `intent_router` | 意图分类、情绪初判、AOP 流程匹配、是否转人工 | 主模型 + 备模型 + `temperature` + `timeout_ms` |
| `chat_reply` | C 端多轮客服主问答、引用溯源、工具调用决策 | 主模型 + 备模型 + `max_tokens` + 系统人设覆写 |
| `agent_copilot` | 坐席侧回复草稿、话术润色、推荐依据 | 主模型 + 备模型 |
| `embedding` | 知识切片与查询文本向量化 | 绑定 Embedding 模型 + `embedding_dim` |
| `rerank` *(可选)* | 混合检索候选切片精排 | 绑定 Rerank 接口（兼容 Cohere / DashScope / BGE Rerank 协议） |
| `auto_analysis` | 会话摘要、意图标签、多维质检分、知识缺口提取 | 强制 JSON Schema 结构化输出 |
| `faq_generation` | 文档提炼 FAQ、历史会话挖掘 FAQ | 强制 JSON Schema 结构化输出 + 温度控制 |

**三层容灾优先级**：`站点覆写主模型 → 租户默认主模型 → 场景备用模型 → .env 环境变量兜底 → 本地确定性规则/BM25 降级`。每次降级均写入 `ai_usage_logs (status='fallback_ok')` 并在后台指标中可视化。

### 4.3 四大业务能力直连 AI Runtime 落地规范

#### ① 知识库能力：多格式解析 + 1536 维规范向量化 + 真 Hybrid RAG

1. **多格式文件入库**：
   - 新增 `POST /api/v1/knowledge/sources/upload`，支持 `.md`、`.txt`、`.pdf`（`pypdf`）、`.docx`（`python-docx`），单文件上限 `25MB`；
   - 原件上传 MinIO 归档，正文由 `ai-engine` 按 Markdown 标题层级与段落边界智能切块（默认 450 字 / 60 字重叠），记录 `section_title` 元数据。
2. **向量化与 `pgvector(1536)` 维度兼容规范**：
   - 保持 `knowledge_chunks.embedding vector(1536)` 以充分发挥 HNSW 索引性能，同时在 `knowledge_chunks` 新增 `embedding_model` 与 `embedding_dim`；
   - 维度统一策略：
     - 支持 `dimensions` 参数的模型（如 OpenAI `text-embedding-3-*`、通义 `text-embedding-v3/v4`、智谱 `embedding-3`）直接请求 `dimensions=1536`；
     - 固定输出 `< 1536` 维的模型（如 `bge-m3` 1024 维、`nomic-embed-text` 768 维）：先执行 L2 单位归一化，再右侧零填充至 1536 维（对同模型向量，数学上 100% 保持原余弦相似度不变）；
     - 固定输出 `> 1536` 维且不支持降维参数的模型：截取前 1536 维并 L2 归一化（界面提示建议选用支持 1536 维模型）；
   - **跨模型防污染**：向量检索 SQL 强制追加 `AND kc.embedding_model = $active_embedding_model`；当管理员更换 `embedding` 路由模型时，知识库页面顶部展示醒目横幅并引导触发异步 `POST /api/v1/knowledge/reindex` 任务。
3. **三路融合混合检索（Hybrid RAG）**：
   - 在严格前置过滤 `tenant_id + site_ids + audience` 下，并行执行：
     - `pgvector` 余弦相似度 Top-20；
     - PostgreSQL `tsvector` BM25 Top-20；
     - `pg_trgm` 相似度 Top-20；
   - 通过 **RRF（Reciprocal Rank Fusion, k=60）** 合并排序；若启用了 `rerank` 路由则对 Top-15 精排返回 Top-K；未配置 Embedding 时平滑退化为 BM25 + Trgm，并在检索测试台明确显示引擎模式。

#### ② AI 回答与人机协同：多轮上下文 + 动态 AOP + 护栏

1. **完整上下文组装**：NestJS 读取最近 10 轮会话消息（排除 `internal_note=true` 的坐席内部备注）、访客当前页面 URL、站点人设配置、以及该站点已启用的 `procedures` 与 `connectors`，统一送入 `ai-engine /v1/chat/respond`。
2. **两阶段 Agent 执行**：
   - `intent_router`：极速判定用户意图、情绪、显式转人工请求及命中的 AOP Procedure；
   - `chat_reply`：将 Hybrid RAG 切片（附编号 `[1][2]...`）+ 命中的 AOP `steps_md` + 关联 `connectors` 工具定义注入 Prompt；若涉及外部工具调用，在 `require_auth` 与 `timeout_ms` 护栏内执行（支持真实 REST 请求或安全沙盒模拟模式开关），最终生成结构化引用回答。
3. **Supervisor 确定性护栏**：
   - 保留代码级强约束：涉及金额承诺超 `refundCapCny` 强制转人工、未通过 HMAC 认证禁止调用受保护流程、回复中意外匹配密钥/凭证模式自动脱敏拦截、RAG 置信度低于 `confidenceThreshold` 自动触发 `handoff_pending`。
4. **坐席 Copilot**：调用 `agent_copilot` 路由，基于完整多轮历史 + 最新知识切片生成可直接发送的回复草稿与引用依据。

#### ③ 自动分析与质检缺口闭环（Auto Analysis）

1. **三类触发入口**：
   - 会话被标记 `resolved` 时自动入队异步分析任务（不阻塞主响应）；
   - 工作台右侧点击「AI 分析 / 重跑分析」（`POST /api/v1/conversations/:id/analyze`）；
   - 「质检与智能分析（`/analytics`）」页一键批量补跑，或 CLI 执行 `omnidesk qa run --limit 50 --wait`。
2. **结构化分析产物（写入 `qa_evaluations` 并回写 `conversations`）**：
   - `summary`（客户诉求 / 处理过程 / 结论）、`intent_category`（意图大类）、`tags_json`（细粒度标签）、`sentiment`（情绪状态）；
   - `accuracy_score`（回答准确度 0–100）、`tone_score`（服务语气 0–100）、`compliance_score`（护栏合规分 0–100）、`resolved`（是否真正解决）；
   - `knowledge_gap_topic`（提炼知识缺口主题）与 `suggested_faq_question`（推荐补充的标准问法）、`reasoning`（质检依据）。
3. **数据驱动仪表盘**：总览看板（`/`）与 `/analytics` 直接聚合真实 `qa_evaluations`、`conversations` 与 `ai_usage_logs`，展示真实质检均值、Top 意图分布、Top 知识缺口榜单（每条缺口直接提供「一键生成 FAQ 草稿」入口）。

#### ④ AI 自动生成与审核发布 FAQ（含 PII 脱敏门禁）

1. **双源生成引擎（均走异步任务 `async_jobs`）**：
   - **文档提炼模式**（`POST /api/v1/faq/generate-from-source`）：指定知识源与生成数量（如 5–20 条），提炼「标准问 + 3–5 条相似问法 + 精炼答复 + 原文引用」；
   - **会话/缺口挖掘模式**（`POST /api/v1/faq/mine-from-conversations`）：按时间窗口与站点扫描高分人工解决会话及高频 `knowledge_gap_topic` 聚类生成 FAQ。
2. **前置 PII 脱敏与去重防护**：
   - 历史会话文本进入 `faq_generation` 模型前，强制经过**正则 + 规则 PII 脱敏器**（将手机号、邮箱、身份证/银行卡号、API Key、具体订单号替换为 `[手机号]`/`[订单号]` 等占位符），杜绝真实客户隐私流入公开 FAQ；
   - 每条生成的草稿自动用 `embedding` 与现有知识库做相似度比对，写入 `duplicate_score` 与 `duplicate_chunk_id`，相似度 ≥ 0.85 时高亮提示“疑似已有同类 FAQ，建议合并或忽略”。
3. **审核发布闭环（`faq_candidates`）**：
   - 状态流转：`draft` → 人工/CLI 编辑审阅 → `approved` → `published`（或 `rejected`）；严禁未审核草稿自动公开；
   - 点击「发布入库」后，系统将其写入 `knowledge_sources (type='faq')` 并自动切片 + 向量化，C 端对话立即可检索引用。

---

## 5. 数据库 Schema 增量设计与迁移机制

### 5.1 幂等迁移机制（解决已有卷不跑 `init.sql` 的问题）

- 新增 `schema_migrations (version TEXT PRIMARY KEY, name TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`；
- 将增量 SQL 置于 `apps/api/src/db/migrations/002_cli_and_ai_center.sql`（并在 `apps/api` 启动时自动按序执行未应用迁移，同时提供 `npm run db:migrate` 手动执行命令）。

### 5.2 新增表清单（10 张）

| 表名 | 核心职责 | 关键字段与索引 |
| :--- | :--- | :--- |
| `schema_migrations` | 数据库迁移版本记录 | `version`(PK), `name`, `applied_at` |
| `admin_users` | 管理员账号 | `id`, `tenant_id`, `email`(UNIQUE), `name`, `password_hash`, `role`(`super_admin`/`ops`/`agent`), `status`, `last_login_at` |
| `cli_pairing_codes` | CLI 设备配对短码 | `id`, `code`(UNIQUE), `device_name`, `hostname`, `platform`, `requested_scopes`, `status`(`pending`/`approved`/`rejected`/`expired`), `approved_device_id`, `poll_secret_hash`, `issued_token_enc`(一次性取出后即清空), `client_ip`, `expires_at` |
| `cli_devices` | 已授权 CLI 设备 | `id`, `tenant_id`, `admin_user_id`, `name`, `hostname`, `platform`, `token_prefix`, `token_hash`(UNIQUE), `scopes`, `status`(`active`/`revoked`), `last_used_at`, `last_ip`, `revoked_at` |
| `web_releases` | 页面发版台账 | `id`, `tenant_id`, `target`(`console`/`widget`), `release_no`(UNIQUE), `sha256`, `storage_key`, `file_count`, `total_bytes`, `note`, `git_commit`, `is_active`, `deployed_by_type`, `deployed_by_id`, `created_at` |
| `audit_logs` | 全量操作审计 | `id`, `tenant_id`, `actor_type`(`admin`/`cli_device`/`system`), `actor_id`, `actor_label`, `action`, `resource_type`, `resource_id`, `summary`, `meta_json`, `ip`, `created_at` |
| `ai_providers` | AI 供应商配置 | `id`, `tenant_id`, `name`, `provider_type`(`openai_compatible`/`anthropic`/`gemini`), `base_url`, `api_key_enc`, `api_key_masked`, `models_json`, `extra_headers_enc`, `timeout_ms`, `max_retries`, `enabled`, `health_status`, `last_latency_ms`, `last_tested_at` |
| `ai_scene_routes` | 场景化模型路由 | `id`, `tenant_id`, `site_id`(NULL 为租户默认), `scene`, `primary_provider_id`, `primary_model`, `fallback_provider_id`, `fallback_model`, `temperature`, `max_tokens`, `timeout_ms`, `daily_token_limit`, `extra_config_json`, `enabled` |
| `ai_usage_logs` | AI 计量与排错日志 | `id`, `tenant_id`, `site_id`, `scene`, `provider_id`, `model`, `prompt_tokens`, `completion_tokens`, `total_tokens`, `latency_ms`, `status`(`ok`/`fallback_ok`/`error`/`budget_blocked`), `error_code`, `created_at` |
| `faq_candidates` | FAQ 审核候选池 | `id`, `tenant_id`, `site_ids`, `audience`, `question`, `similar_questions_json`, `answer`, `origin_type`(`source`/`conversation_mining`/`gap`), `origin_refs_json`, `duplicate_chunk_id`, `duplicate_score`, `status`(`draft`/`approved`/`published`/`rejected`), `published_source_id`, `reviewed_by`, `created_at`, `updated_at` |
| `async_jobs` | 异步长任务状态表 | `id`, `tenant_id`, `type`(`kb_reindex`/`qa_batch`/`faq_generate`/`faq_mine`), `status`(`queued`/`running`/`succeeded`/`failed`), `progress_pct`, `total_items`, `processed_items`, `payload_json`, `result_json`, `error_message`, `created_by`, `started_at`, `finished_at`, `created_at` |

*(注：含 `schema_migrations` 共 11 张新表，业务表 10 张)*

### 5.3 现有表扩展（3 张）

- `knowledge_sources`：新增 `embedding_model TEXT`、`last_indexed_at TIMESTAMPTZ`、`index_error TEXT`
- `knowledge_chunks`：新增 `embedding_model TEXT`、`embedding_dim INTEGER`；补建组合索引 `(tenant_id, embedding_model)`
- `qa_evaluations`：新增 `intent_category TEXT`、`tags_json JSONB NOT NULL DEFAULT '[]'`、`compliance_score NUMERIC(4,2)`、`summary TEXT`、`reasoning TEXT`、`suggested_faq_question TEXT`、`analysis_mode TEXT NOT NULL DEFAULT 'ai'`

---

## 6. 后端与 AI 引擎接口总览

### 6.1 NestJS (`apps/api`) 新增模块与端点

- **`AuthModule` (`/api/v1/auth`)**：`POST /login`、`POST /logout`、`GET /me`、`PATCH /password`
- **`CliModule` (`/api/v1/cli`)**：
  - `POST /pair/start`、`POST /pair/poll`
  - `GET /pair/:code`、`POST /pair/:code/approve`、`POST /pair/:code/reject`
  - `GET /devices`、`POST /devices/:id/revoke`
  - `GET /skill-meta`、`GET /skill-package?format=zip`
- **`ReleasesModule` (`/api/v1/releases`)**：
  - `GET /?target=console|widget`、`GET /current?target=console|widget`
  - `POST /deploy`（multipart `.tar.gz` + manifest）
  - `POST /:releaseNo/rollback`
- **`AiProvidersModule` (`/api/v1/ai`)**：
  - `GET/POST /providers`、`PATCH/DELETE /providers/:id`、`POST /providers/:id/test`、`POST /providers/:id/fetch-models`
  - `GET /routes`、`PUT /routes/:scene`
  - `GET /usage?range=7d&scene=...`
- **`FaqModule` (`/api/v1/faq`)**：
  - `GET /candidates`、`PATCH /candidates/:id`、`DELETE /candidates/:id`
  - `POST /generate-from-source`（返回 `jobId`）、`POST /mine-from-conversations`（返回 `jobId`）
  - `POST /candidates/:id/approve`、`POST /candidates/:id/reject`、`POST /candidates/:id/publish`、`POST /candidates/batch-publish`
- **`AnalyticsModule` (`/api/v1/analytics`)**：
  - `GET /qa`、`GET /gaps`、`POST /run-batch`（返回 `jobId`）
  - 并在 `ConversationsController` 新增 `POST /api/v1/conversations/:id/analyze`
- **`KnowledgeController` 增强**：
  - `POST /api/v1/knowledge/sources/upload`（multipart 文档解析 + 切片 + 向量化）
  - `POST /api/v1/knowledge/reindex`（返回 `jobId`）
- **`JobsModule` (`/api/v1/jobs`)** & **`AuditModule` (`/api/v1/audit`)**：
  - `GET /api/v1/jobs`、`GET /api/v1/jobs/:id`
  - `GET /api/v1/audit`

### 6.2 FastAPI (`apps/ai-engine`) 内部接口（全部校验 `X-Internal-Token`）

- `POST /v1/runtime/cache/invalidate`：立即清空指定租户的 Provider/Route 缓存
- `POST /v1/runtime/test-provider` & `POST /v1/runtime/fetch-models`：统一协议连通测试与模型拉取
- `POST /v1/documents/parse`：解析 MD / TXT / PDF / DOCX 并执行语义分块
- `POST /v1/embeddings`：批量向量化（自动完成 1536 维规范适配 + 记录 `ai_usage_logs`）
- `POST /v1/rag/search`：`pgvector` + `tsvector` + `pg_trgm` RRF 混合检索 + 可选 `rerank`
- `POST /v1/chat/respond`：多轮历史 + 动态 AOP/Tools + 场景路由 + Supervisor 护栏
- `POST /v1/copilot/suggest`：接入 `agent_copilot` 路由
- `POST /v1/analyze/conversation`：输出结构化摘要、意图、质检分与知识缺口
- `POST /v1/faq/generate-from-source` & `POST /v1/faq/mine-from-conversations`（内置 PII 脱敏 + 向量去重）

---

## 7. 管理中台 (`apps/console`) 信息架构升级

严格遵循 [03-UI设计规范.md](./03-UI设计规范.md) 的视觉令牌与紧凑信息密度，侧边栏平滑演进为 4 个分组、9 个核心页面 + 登录页：

```text
登录页 (/login) —— 生产默认强鉴权；本地 AUTH_DEV_BYPASS=true 时可直进

侧边栏导航：
├── 运营与协同
│   ├── 总览看板 (/)                    [增强：接入真实质检均分、AI 消耗与缺口提醒卡片]
│   ├── 人机协同工作台 (/inbox)         [增强：右侧面板新增「AI 自动分析摘要/质检卡片」与一键重跑]
│   └── 质检与智能分析 (/analytics)     [新增：质检明细、意图分布、知识缺口榜单 + 一键生成 FAQ + 批量分析任务进度]
├── 多网页端适配
│   ├── 多站点接入 (/sites)             [增强：可配置站点级 AI 场景路由覆写；嵌入码指向热更新 /widget/omnidesk.js]
│   └── 多端嵌入沙盒 (/sandbox)
├── AI 能力中心
│   ├── AI 模型与接口 (/ai-providers)   [新增：多供应商 API Key 加密配置、探活、7 大场景路由表、预算上限、Token 用量面板]
│   ├── AI 流程与护栏 (/ai)             [保留：AOP 业务流程、护栏红线、MCP/REST 连接器]
│   └── 知识库与 FAQ (/knowledge)       [增强：三 Tab ——「知识源台账（上传/向量状态/重建索引）」「FAQ 审核池（生成/挖掘/去重提醒/一键发布）」「Hybrid 检索测试」]
└── 系统与发布
    └── CLI 与发布中心 (/cli)           [新增：四 Tab ——「Skill 下载与安装」「设备配对审批(/cli?code=...)与管理」「页面发版与秒级回滚(Console/Widget)」「操作审计日志」]
```

---

## 8. 分阶段迭代路线图与验收标准（DoD）

整体分 **4 个阶段（约 10–12 人日）** 递进交付，每阶段独立构建、验证、可上线：

### Phase 1：安全底座、迁移框架与 AI API 配置中心（2–3 天）

- **交付物**：
  1. 幂等 SQL 迁移器 + `002_cli_and_ai_center.sql` + Drizzle Schema 更新；
  2. `CryptoService`（AES-256-GCM）、`AuthModule`（含登录页、JWT/Cookie、Socket.IO 鉴权、本地 `AUTH_DEV_BYPASS` 保护）、`AuditModule`、`JobsModule` 骨架；
  3. `AiProvidersModule`（CRUD、SSRF 校验、探活、拉取模型、7 场景路由、预算与用量 API）；
  4. `apps/ai-engine`：`X-Internal-Token` 校验、`ProviderGateway`（OpenAI-Compat / Anthropic / Gemini + 主备切换 + `ai_usage_logs` 写入）与缓存热失效接口；
  5. `apps/console`：登录页 + 「AI 模型与接口 (`/ai-providers`)」页面；Nginx 收口 `/ai-engine/` 暴露。
- **验收标准（DoD）**：
  - 未登录访问管理 API 与 Socket.IO 返回 `401`，登录后全流程正常；
  - 后台可添加多厂商 AI API，数据库密文存储、接口仅返掩码，探活测试返回真实延迟与模型清单；
  - 更改任意场景路由 1 秒内热生效，无需重启容器。

### Phase 2：四大 AI 业务能力全链路打通（3–4 天）

- **交付物**：
  1. **知识库升级**：MD/TXT/PDF/DOCX 上传解析、Embedding 自动生成（`1536` 维规范适配）、异步 `reindex` 任务、`pgvector + BM25 + Trgm` RRF 混合检索（含可选 Rerank）；
  2. **AI 回答与 Copilot 升级**：多轮历史上下文、动态读取 `procedures` / `connectors`、主备模型容灾、Supervisor 确定性护栏；
  3. **自动分析与质检**：`resolve` 异步自动分析、手动重跑、批量补跑、`qa_evaluations` 真实落库、`/analytics` 页面与总览看板真实化；
  4. **FAQ 闭环**：文档提炼 + 会话/缺口挖掘（强制 PII 脱敏 + 向量去重提示）→ 后台「FAQ 审核池」→ 一键发布并向量化入库。
- **验收标准（DoD）**：
  - 上传真实 PDF/Markdown 后自动写入非空 `embedding`，Hybrid Search 可跨同义词语义命中；
  - 多轮对话真实走配置的 AI API 并记录 Token 消耗；关闭主模型时自动切换备用模型无感恢复；
  - 会话解决后自动产出结构化摘要、多维质检分与知识缺口；
  - 挖掘出的 FAQ 中所有手机号/邮箱/订单号均已脱敏，审核发布后沙盒对话秒级命中引用。

### Phase 3：CLI 工具、设备配对与 Skill 后台打包分发（2–3 天）

- **交付物**：
  1. 新建 `apps/cli` 子包，实现全量运维命令、`--json` 输出、多 Profile 凭据存储（`~/.omnidesk/credentials.json`, `0600`）、版本兼容提醒、`--wait` 异步任务轮询；
  2. 实现 `CliModule`：设备配对短码、轮询签发永久令牌、设备列表/吊销（Redis 即时黑名单）、Scope 权限校验；
  3. 制作 `omnidesk-admin` Skill 模板与 `esbuild` 单文件打包流水线，实现 `GET /api/v1/cli/skill-package` 动态注参打包下载 + `CHECKSUMS.sha256` + `install.sh / install.ps1`；
  4. `apps/console` 新增「CLI 与发布中心 (`/cli`)」的 Skill 下载、设备配对审批（`/cli?code=...` 直达）与审计日志 Tab。
- **验收标准（DoD）**：
  - 管理员从后台下载 Skill `.zip`，在干净目录运行安装脚本后即可直接使用 `omnidesk` 命令且 Agent 能正常加载该 Skill；
  - 完成 `omnidesk auth login` → 后台批准 → 通过 CLI 端到端完成“查看看板、配置 AI Key、上传知识文档、执行质检分析、审核发布 FAQ”；
  - 后台吊销设备后，本地 CLI 立即失效（`401`）。

### Phase 4：页面线上迭代发布流水线与全链路联调验收（2 天）

- **交付物**：
  1. `apps/widget` 最小工程化构建（包装现有 `omnidesk-embed.js` 输出 `/widget/omnidesk.js`）；
  2. `docker-compose.yml` 与 `infra/nginx/default.conf` 改造（共享发布卷 `./data/releases`、分级缓存、`client_max_body_size` 放开、初始化默认软链）；
  3. `ReleasesModule`：SHA-256 与 Zip-Slip 安全校验、MinIO 归档、相对路径跨平台原子软链切换、版本台账与秒级回滚；
  4. CLI `web build / deploy [--dry-run] / releases / current / rollback` + 后台 `/cli` 发版记录与回滚 UI；
  5. 全链路 E2E 回归测试与部署文档更新。
- **验收标准（DoD）**：
  - 本地修改 `apps/console` 与 `apps/widget` 后，执行 `omnidesk web deploy --dry-run` 预检通过，执行正式 `deploy` 后无需重启任何容器，刷新浏览器即时看到新版本且 `/release-meta.json` 一致；
  - 执行 `omnidesk web rollback <上一版本>`，1 秒内无损回退，且整个过程在 `audit_logs` 完整可查。

---

## 9. 默认工程决策汇总（可直接启动实施）

本终版方案已内置以下推荐默认决策，如无调整可直接按此启动 Phase 1 开发：

1. **鉴权默认策略**：默认启用真实管理员登录（`.env` 初始化超管账号），仅在 `NODE_ENV=development` 时允许开启 `AUTH_DEV_BYPASS=true` 方便本地联调。
2. **页面迭代覆盖范围**：统一发布引擎同时支持 `console` 与 `widget`（Phase 4 同步完成 `apps/widget` 最小工程化包装并接入热发版）。
3. **Skill 分发形态**：后台下载的 Skill 包内置 `esbuild` 单文件 `cli/omnidesk.mjs`（解压即用、零源码依赖即可全量运维；需要迭代前端页面代码时在本地仓库运行）。
4. **AI 协议覆盖范围**：首期内置 `openai_compatible` + `anthropic` + `gemini` 三大协议轻量适配层，统一支持海内外云模型、中转站与私有 Ollama / vLLM。
