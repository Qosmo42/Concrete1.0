# 贡献指南 (Contributing Guide)

欢迎参与慧云快投（Cast）的开发！本文覆盖开发环境、仓库结构、后端 / 前端 / Android 架构与开发规范、提交前检查及安全要求。

> 面向 AI 协作者的英文精简规则与领域不变量见 [AGENTS.md](./AGENTS.md)。

---

## 目录

- [环境](#环境)
- [项目结构](#项目结构)
- [后端开发规范](#后端开发规范)
- [前端开发规范](#前端开发规范)
- [Android 开发规范](#android-开发规范)
- [提交前检查](#提交前检查)
- [提交规范](#提交规范)
- [重要约束](#重要约束)
- [常用文件位置](#常用文件位置)
- [代码风格](#代码风格)
- [文档维护](#文档维护)
- [安全要求](#安全要求)
- [开发环境提示](#开发环境提示)

---

## 环境

- **Go**：1.27（Go module 为 `github.com/SHXZ-OSS/Cast`，`go.mod` 位于仓库根目录）
- **Node.js / pnpm**：Node.js 24+、pnpm 12（前端包位于 `web/`）
- **Android**：JDK 21、Android SDK（`compileSdk` / `targetSdk` 37，`minSdk` 26，工程位于 `android/`）
- **Lint 工具**：`golangci-lint` 2.15（配置 `.golangci.yml`）、Vite+ Oxlint/Oxfmt（配置 `web/vite.config.ts`）、detekt 2.0（配置 `android/detekt.yml`）

```bash
# 后端开发模式（仓库根目录，默认读取 config.json）
go run . -debug

# 前端开发模式（代理 /api 至 127.0.0.1:3005，自动注入 __INITIAL_DATA__）
cd web
pnpm install
pnpm dev
```

---

## 项目结构

```text
.                               # Go 后端模块根目录（go:embed all:web/dist）
├── main.go                     # 应用入口、嵌入前端与优雅退出
├── config/                     # config.json 加载、默认值、CAST_* 环境变量覆盖与原子持久化
├── logger/                     # zap 按天轮转应用日志（logs/）、审计日志（audit/）与 Gin Writer
├── templates/                  # 独立 HTML 错误页模板与渲染器
├── types/                      # 认证会话、WebSocket 信令信封与房间摘要结构体
├── utils/                      # 统一响应、业务错误、分页、AES-GCM 加密与 URL/Cookie 工具
├── services/
│   ├── auth/                   # HS256 JWT HttpOnly Cookie 签发与解析
│   ├── oidc/                   # OIDC Discovery 缓存、PKCE S256、allowed_roles/admin_roles 校验
│   ├── challenge/              # 官方 altcha-lib-go/v2 PoW 挑战签发、校验与防重放
│   ├── rtc/                    # STUN/TURN 列表规范化与 coturn HMAC-SHA1 短期动态凭据签发
│   ├── apk/                    # 纯 Go ZIP/AXML 解析与安装包覆盖存储
│   └── cast/                   # 内存投屏房间中心（Hub）、1:1 审批与信令转发
└── api/
    ├── middlewares/            # BasePath、SecurityHeaders、Audit、OptionalAuth、ReceiverAuth、AdminAuth
    ├── handlers/
    │   ├── admin/              # 系统状态、房间详情、应用/审计日志查询清理、Android APK 发布
    │   ├── auth/               # OIDC 登录回调、当前用户、登出与 --debug 调试登录
    │   ├── cast/               # 挑战签发、房间查询与收/发端 WebSocket 升级
    │   ├── system/             # /api/ping 与 /api/system/info
    │   └── spa.go              # 嵌入式 SPA 首页渲染与 __INITIAL_DATA__ / <base> 注入
    └── routes/routes.go        # 路由注册与中间件顺序

web/                            # 独立前端工程，pnpm build 输出至 web/dist
├── vite.config.ts              # Vite+ 构建、开发代理、lint 与 fmt 配置
├── pnpm-workspace.yaml         # Vite+ catalog 与依赖构建策略
└── src/
    ├── api/                    # 统一请求封装、ApiError/RawResponseError、401 事件与分域接口
    ├── contexts/               # Website、Auth（BroadcastChannel 跨标签登出同步）、Notice
    ├── services/               # SignalingSocket、媒体采集、单连接 WebRTC 引擎与统计采样
    ├── hooks/                  # 接收端/发射端会话状态机、媒体设备、标题与配色同步
    ├── router/                 # 路由表（React.lazy + 悬停 preload）、ReceiverGuard、AdminGuard、AppShell
    ├── components/             # ui/、common/、shell/、receive/、send/、admin/
    ├── pages/                  # EntryPage、SendPage、ReceivePage、AuthErrorPage 与 admin/*
    ├── styles/                 # 浅/深色令牌（theme.css）、通用样式与舞台样式
    ├── types/ & utils/         # 公共类型、纯浏览器 APK/AXML 解析、默认设备名与本地存储工具

android/                        # Android 原生发射端（com.shxzhy.cast）
├── version.properties          # 语义化版本号（自动推导 versionCode 并附加 git 标识）
├── config.properties.example   # 编译期 SERVER_URL 配置模板（config.properties 已 gitignore）
├── keystore.properties.example # 发布签名模板（keystore.properties 已 gitignore）
├── detekt.yml                  # detekt + ktlint-wrapper 规则
└── app/src/main/kotlin/com/shxzhy/cast/
    ├── CastApp.kt              # Application 入口（通知渠道、启动缓存清理、Debug StrictMode）
    ├── MainActivity.kt         # 主页面宿主、权限与 MediaProjection 申请、启动静默检查更新
    ├── SettingsActivity.kt     # 投屏设置与版本检查/日志导出独立 Activity
    ├── data/                   # 协议、偏好设置、单例 OkHttp、PoW 求解、WS 信令、更新器、日志打包
    ├── rtc/                    # CastMediaEngine、RtcTransport、MediaCaptureController、Screen/Camera/SystemAudio 采集、CastForegroundService、CastController
    └── ui/                     # theme/（M3 Expressive）、cast/、settings/、scanner/、update/
```

运行时数据目录由 `config.json` 中的 `server.data_path` 决定（默认 `./data`），包含：

- `<data_path>/logs/app_YYYY-MM-DD.log`：zap 结构化 JSON 应用日志
- `<data_path>/audit/audit_YYYY-MM-DD.jsonl`：管理与 API 审计日志（记录 `username`）
- `<data_path>/updates/cast.apk`：Android 最新安装包（单文件原子覆盖，无历史留存）

---

## 后端开发规范

### 1. 启动与关闭顺序

`main.go` 按以下顺序初始化与退出：

1. `config.Load()` 加载 `config.json` 与 `CAST_*` 环境变量，`config.SetDebug()` 设置运行模式。
2. `logger.Initialize()` 初始化应用日志，`logger.InitializeAudit()` 初始化审计日志。
3. `utils.InitializeVault()` 用 `security.master_key` 初始化对称加密器。
4. 通过 `fs.Sub(embeddedWeb, "web/dist")` 读取内嵌前端，`routes.SetupRouter()` 注册路由。
5. 启动 PoW 过期挑战定期清理协程与 HTTP 服务。
6. 收到 `SIGINT` / `SIGTERM` 后：先关闭 HTTP 服务，再 `castsvc.Global.CloseAll()` 断开所有 WebSocket 连接，最后关闭审计日志与应用日志。

### 2. 分层与数据流

```text
api/routes
  → api/middlewares (BasePath / SecurityHeaders / Gzip / Audit / Auth)
  → api/handlers/{domain} (参数绑定、校验、调用 service 与统一响应)
  → services/{domain} (内存态房间中心、OIDC、ALTCHA、TURN 凭据、APK 解析)
  → types / utils / config.Get()
```

- 全部运行状态驻留内存，**不引入数据库与 Redis**。
- 读取配置统一调用 `config.Get()`，不要在包级变量缓存配置副本。
- 写回配置仅限 `config.UpdateAndroidVersion()`（原子写入 `config.json`，不泄漏环境变量覆盖）。

### 3. 统一响应与错误

所有接口统一使用 `utils/response.go` 与 `utils/pagination.go`：

| 函数 | 用途 |
| --- | --- |
| `utils.RespondOK(c, data)` | 成功响应，`nil` 切片自动规范为 `[]` |
| `utils.RespondOKWithCache(c, data)` | 带弱 ETag 协商的成功响应 |
| `utils.RespondPaginated(c, items, total, page, pageSize)` | 分页列表响应 |
| `utils.RespondSuccess(c, message)` | 仅返回提示文本的成功响应 |
| `utils.RespondError(c, err)` | 错误响应，自动按 `Accept` 协商返回 HTML 错误页或 JSON |

- JSON 响应始终返回 HTTP 200，业务状态放在 `code` 字段（`200` 表示成功）；`Accept` 明确请求 `text/html` 时返回真实 HTTP 状态码的独立错误页（含 `request_id`）。
- 两种错误响应均写入 `X-Cast-Error` 响应头（URL 编码后的错误说明）。
- 预期业务错误使用 `utils.NewError(status, message)`；**禁止**在 handler 中直接 `c.JSON(200, gin.H{...})`。

### 4. 认证、权限与中间件

- `middlewares.OptionalAuthMiddleware()`：解析 JWT Cookie，供 `/api/auth/me` 与 SPA 初始数据注入使用。
- `middlewares.ReceiverAuthMiddleware()`：保护 `/api/ws/receive`，校验账号角色命中 `allowed_roles` 或 `admin_roles`。
- `middlewares.AdminAuthMiddleware()`：保护 `/api/admin/*`，校验账号角色命中 `admin_roles`；`auth.enabled == false` 时默认放行本地虚拟管理员。
- 在 handler 中统一使用 `middlewares.GetUserFromContext(c)` 读取当前用户，不要直接读 Gin context 键。
- 调试登录 `GET /api/login` 仅在 `--debug` 模式下注册，必须校验 `security.master_key`（`?secret=` 或 `Authorization: Bearer`），前端不暴露未认证调试入口。
- 发射端免登录接入，凭 6 位投屏码与官方 ALTCHA v2（`services/challenge`）一次性 PoW 校验防滥用。

### 5. 投屏房间、信令与 STUN/TURN

- `services/cast.Hub` 维护全部在线接收端（`rooms`）与发射端映射（`senders`）。
- 每个房间同一时刻最多只有一个 `Active` 会话与一个 `Pending` 待确认请求（30 秒审批超时）。
- 仅在会话确认（`cast:accepted`）时，调用 `rtc.ICEServers("r-"+sess.ID)` 与 `rtc.ICEServers("s-"+sess.ID)` 分别为接收端和发射端签发短期 coturn `use-auth-secret`（HMAC-SHA1）临时凭据；不在 `room:ready` 阶段提前暴露 TURN 凭据。
- `services/cast/relay.go` 仅做 `signal:offer`、`signal:answer`、`signal:candidate`、`cast:meta` 与 `cast:request_software_video` 转发，并维护统计计数与活跃时间戳。接收端检测到视频解码停滞时发送 `cast:request_software_video`，发射端通过 `RtpTransceiver.setCodecPreferences` 切到 VP8 软件编码并重新协商 SDP。

### 6. 日志、审计与 Android 更新存储

- 应用日志与审计日志按天切分，查询统一通过流式窗口读取（`logger.ReadAppLogs` / `logger.ReadAuditLogs`）。
- `AuditMiddleware` 记录 `username`（非 `sub`），跳过 `GET /api/admin/status` 轮询；对 `multipart/form-data`、`/api/admin/android/upload` 跳过请求体采集，对 `/api/app/android/download` 跳过响应体缓冲与 gzip。
- `services/apk` 使用纯 Go ZIP + 二进制 AXML 解析校验上传的 APK（包名须等于 `android.package_name`，`versionCode` 须 `>=` 当前版本），原子覆盖 `<data_path>/updates/cast.apk` 并更新 `config.json`。下载接口直接使用 `http.ServeContent` 基于文件 `mtime` 处理缓存，不在服务端计算 SHA-256。

---

## 前端开发规范

### 1. 目录职责与数据流

- `api/client.ts` 统一封装 `fetch`（带 `base_path` 处理），将业务错误抛为 `ApiError`、非 JSON 原始响应抛为 `RawResponseError`，401 统一经 `authEvents.ts` 广播。
- `contexts/AuthContext.tsx` 使用 `BroadcastChannel` 同步跨标签页登出；`contexts/NoticeContext.tsx` 负责 Toast 与原始异常详情弹窗。
- `router/routes.ts` 集中声明路由与悬停 `preload`；`/receive` 受 `ReceiverGuard` 保护（未登录直接跳转 OIDC 登录），`/admin/*` 受 `AdminGuard` 保护并拆分为 4 个独立路由页（`/admin/status`、`/admin/app-logs`、`/admin/audit-logs`、`/admin/android`）。

### 2. 单连接 WebRTC 引擎

- `services/rtc-common.ts` 的 `RtcSession` 统一管理发射端（Offerer）与接收端（Answerer）的 `RTCPeerConnection` 生命周期、远端 SDP 前候选队列缓存、断网恢复（`online`）与最多 3 次退避 `iceRestart`。
- `services/rtc-sender.ts` 负责推流、SDP 码率提示注入与热切换轨道（`replaceTrack`）；`services/rtc-receiver.ts` 负责接流与统计透传。
- `services/rtc-stats.ts` 基于 `RTCStatsReport` 的 `selectedCandidatePair` 实时识别链路类型并展示为 `P2P (LAN)`、`P2P (NAT)` 或 `TURN Relay`。
- `hooks/useMediaDevices.ts` 仅在用户主动打开设置或刷新设备时枚举设备，**不在进入 `/send` 时提前弹窗申请摄像头/麦克风权限**；已选设备 ID、画质与麦克风开关持久化在 `localStorage`。

### 3. UI 与样式

- 样式令牌集中在 `web/src/styles/theme.css`，基于 Tailwind CSS v4 + shadcn/ui，同步浅/深色系统配色。
- 品牌名固定为 `慧云快投`，不引入动态站点名配置。
- 管理端与设置类 UI 保持扁平收敛，避免多余副标题、无意义状态徽章和框中套框。
- `hooks/useEffect` 中不得同步调用 `setState`（由 Vite+ Oxlint `react/set-state-in-effect` 强制校验）；手动刷新使用递增状态触发或事件处理器内驱动。

---

## Android 开发规范

### 1. 架构与 UI

- 100% Jetpack Compose + Material 3 Expressive（`1.5.0`），无 XML 布局、Fragment 或 ViewBinding。
- 双 Activity 架构：`MainActivity`（投屏主界面、权限与 `MediaProjection` 申请、启动时静默检查更新）与 `SettingsActivity`（投屏设置、手动检查更新与日志导出）；二维码扫描通过 `QrScannerDialog`（CameraX + ZXing）承载。
- 所有投屏前台通知、信令连接与媒体采集由 `CastForegroundService` 托管，对外通过 `CastController` 暴露 `StateFlow<CastUiState>`，不把 `SurfaceViewRenderer` 强引用长期挂在静态单例中（使用 `WeakReference` 并在 `DisposableEffect` 异步安全解绑释放）。

### 2. 媒体引擎与线程模型

- 底层直接使用 `io.github.webrtc-sdk:android`（标准 `org.webrtc.*` 包）。
- `CastMediaEngine` 通过单线程 `rtcDispatcher = Dispatchers.IO.limitedParallelism(1)` + `stateMutex` 串行化全部会话、采集与传输状态迁移；WebRTC 与 Compose 回调只投递命令，不在回调线程直接改状态。
- `ReusableScreenCapturer` 复用单次授权的 `MediaProjection` 与 `VirtualDisplay`，投屏中热切换屏幕/摄像头不重复弹窗。
- `SystemAudioCapturer`（Android 10+）通过 `JavaAudioDeviceModule.AudioBufferCallback` 将 `AudioPlaybackCapture` 的 16-bit PCM 音频非阻塞混入 WebRTC 录制缓冲区，支持麦克风关闭时仅传系统内录、开启时自然混音。
- `CastCameraCapturer` 基于 CameraX 固定主摄前后切换，支持双指平滑缩放与前置镜面反转。
- `HttpClients` 维护全局复用单例 `OkHttpClient`（普通请求与 300 秒下载专用客户端），禁止在每次会话或挑战中新建未回收的 `OkHttpClient`。

### 3. 应用内更新与日志导出

- `AppUpdater` 查询 `/api/app/android/latest` 并通过 `HttpClients.download` 流式下载至 `cacheDir/updates/`，经 `FileProvider` 调起系统安装器；`CastApp.onCreate` 启动时自动清理旧更新安装包缓存。
- `CastLogs` 通过 `logcat -d -v time --pid` 收集当前进程日志并附带设备与版本头信息，写入 `cacheDir/logs/` 后通过系统分享（`Intent.ACTION_SEND`）导出。

### 4. 构建变体与版本

- `android/version.properties` 维护语义化 `versionName`，`app/build.gradle.kts` 自动推导 `versionCode` 并拼接当前 git 分支与短提交号。
- 三种构建变体：`debug`（`.debug` 包名后缀 + `debug.serverUrl`）、`canary`（正式包名 + 可调试 + `release.serverUrl`）、`release`（正式包名 + R8 混淆与资源压缩 + `release.serverUrl`）。

---

## 提交前检查

提交 PR 前请在本地完整运行以下命令并确保 0 错误、无未提交的格式变动：

```bash
# 1. 前端（web/）
cd web
pnpm install
pnpm format
pnpm lint
pnpm typecheck
pnpm build

# 2. 后端（仓库根目录，需在前端 build 生成 web/dist 后执行）
cd ..
gofmt -l .            # 必须无输出
go vet ./...
golangci-lint run
go build ./...
go mod tidy

# 3. Android（android/）
cd android
./gradlew detekt --auto-correct
./gradlew lintDebug
./gradlew assembleRelease
```

PR 触发的 `.github/workflows/pr-check.yml` 会并行执行 PR 标题校验、Web & Go 后端检查与 Android 检查，并在全部结束后汇总结果自动评论到 PR。

---

## 提交规范

本项目使用 [Conventional Commits](https://www.conventionalcommits.org/)，提交信息与 PR 标题均须遵循：

```text
<type>(<scope>): <subject>

[optional body]

[optional footer]
```

允许的类型：`feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`chore`、`ci`、`build`、`revert`。

示例：

```text
feat(rtc): 切换为单连接 STUN/TURN 动态凭据选路
fix(android): 修复屏幕与摄像头热切换时的音轨状态同步
refactor(admin): 拆分管理后台独立路由页面
docs(contributing): 补全三端架构与开发规范
```

---

## 重要约束

- **不维护自动化测试文件**：本仓库不包含单测/集成测试套件，不要主动新增 `*_test.go`、`*.test.ts` 或 Android 单元测试；以静态检查、类型检查、完整构建和实际端到端联调为准。
- **固定品牌名**：应用名固定为 `慧云快投`，无需做可配置站点名。
- **无数据库、无 Redis**：投屏房间状态驻留内存，持久化仅限配置文件、按天轮转日志与单文件更新包。
- **不保留死代码与兼容垫片**：废弃的协议字段、兼容分支和未使用的辅助函数应直接删除。
- **注释简短直接**：仅在模块或函数顶部简述用途，不写逐行解释或过程性注释。
- **未执行的检查不宣称通过**。

---

## 常用文件位置

| 领域 | 路径 |
| --- | --- |
| 服务入口与前端嵌入 | `main.go` |
| 配置与环境变量 | `config/config.go`、`config.example.json` |
| 路由与中间件 | `api/routes/routes.go`、`api/middlewares/` |
| 统一响应与分页 | `utils/response.go`、`utils/pagination.go` |
| 投屏房间与信令中心 | `services/cast/{hub,session,relay,peer}.go` |
| STUN/TURN 凭据签发 | `services/rtc/rtc.go` |
| OIDC / JWT / ALTCHA | `services/oidc/`、`services/auth/`、`services/challenge/` |
| APK 解析与更新存储 | `services/apk/{apk,store}.go`、`api/handlers/admin/android.go` |
| 应用与审计日志 | `logger/{logger,audit,gin}.go`、`api/handlers/admin/{logs,audit}.go` |
| Web 请求与上下文 | `web/src/api/`、`web/src/contexts/` |
| Web RTC 引擎与统计 | `web/src/services/{rtc-common,rtc-sender,rtc-receiver,rtc-stats}.ts` |
| Web 会话状态机 | `web/src/hooks/{useReceiverSession,useSenderSession}.ts` |
| Web 路由与管理后台 | `web/src/router/`、`web/src/pages/admin/`、`web/src/components/admin/` |
| Android 服务与状态控制 | `android/app/src/main/kotlin/com/shxzhy/cast/rtc/{CastForegroundService,CastController}.kt` |
| Android 媒体引擎与采集 | `android/app/src/main/kotlin/com/shxzhy/cast/rtc/{CastMediaEngine,RtcTransport,MediaCaptureController,ReusableScreenCapturer,CastCameraCapturer,SystemAudioCapturer}.kt` |
| Android 更新与日志导出 | `android/app/src/main/kotlin/com/shxzhy/cast/data/{AppUpdater,CastLogs,HttpClients}.kt` |

---

## 代码风格

### Go

- 遵循 Effective Go；先 `gofmt`，再通过 `.golangci.yml`（含 `goimports`、`gci`、`golines`、`gofumpt`、`errcheck`、`gosec` 等）。
- 导出符号遵循 Go 驼峰命名，JSON 字段统一使用 `snake_case`。
- 错误必须显式处理（包括关闭句柄、删除临时文件等）。

### TypeScript / React

- 启用严格模式（`tsconfig.json`），禁止 `any`，类型导入统一使用 `import type`。
- 组件与类型使用 `PascalCase`（不加 `I` 前缀），函数与变量使用 `camelCase`，常量使用 `UPPER_SNAKE_CASE`。
- 格式化与 Lint 规则统一维护在 `web/vite.config.ts` 的 `fmt` / `lint` 块中，由 Vite+ 执行。

### Kotlin / Compose

- 遵循 `android/detekt.yml`（detekt 2.0 + ktlint-wrapper）与 Android Lint。
- 明确处理可空性，避免对可空值使用 `!!`；涉及高 API 的调用必须具备显式 `Build.VERSION.SDK_INT` 守卫。

---

## 文档维护

- `README.md` 只保留项目简介、技术栈、目录概览、快速开始、文档索引与检查命令。
- `CONTRIBUTING.md` 是面向开发者的中文主架构与开发规范文档，新增接口、配置项、构建或端侧架构变更时同步更新。
- `AGENTS.md` 使用英文，面向 AI 协作者，聚焦领域不变量、关键边界与验证命令；`CLAUDE.md` 与 `GEMINI.md` 均以 `@AGENTS.md` 指向同一来源。
- 不新增 `docs/` 目录，不保留一次性设计稿或过期方案文档。

---

## 安全要求

1. **严禁硬编码密钥与环境地址**：`config.json`、`android/config.properties`、`android/keystore.properties` 均不入库，只提交对应 `.example` 模板。
2. **保护鉴权与防滥用边界**：不得绕过 `ReceiverAuthMiddleware`、`AdminAuthMiddleware`、ALTCHA v2 PoW 校验或 `--debug` 模式 `master_key` 校验。
3. **最小化凭据暴露**：TURN 凭据仅在 `cast:accepted` 时按会话现签发；密码、JWT、TURN `turn_auth_secret` 与 `master_key` 严禁写入应用日志、审计日志或响应体。
4. **严格校验外部输入**：APK 上传必须服务端重新解析 AXML 校验包名与版本号；重定向回跳必须经过同源安全校验。
5. **不引入不安全密码学原语**：除 coturn REST API 协议规范强制要求 `HMAC-SHA1` 签发短期 TURN 凭据外，其余加密与签名均使用现代安全算法（AES-GCM、HS256、SHA-256）。
6. **Release 禁止明文 HTTP**：Android Release 构建不放宽网络安全策略。

---

## 开发环境提示

- Windows 开发者建议关闭自动 CRLF 转换，避免格式化工具与 Git 换行符冲突：

```bash
git config core.autocrlf false
```

- 前端在 `pnpm dev` 模式下会自动将 `/api`（含 WebSocket）代理到 `VITE_BACKEND_URL`（默认 `http://127.0.0.1:3005`），并从 Go 首页提取 `window.__INITIAL_DATA__` 注入本地 HTML。
