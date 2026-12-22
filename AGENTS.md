# Agent Instructions for Cast

## Project Context

Cast (`慧云快投`) is a lightweight wireless screen-casting system for classrooms and meeting rooms at Shanghai Xingzhi High School. A single Go binary serves the signaling/admin backend with the React frontend embedded via `go:embed`, paired with a native Android sender app (`com.shxzhy.cast`).

**Stack**:

- Backend (repo root): Go 1.27, Gin, `go-oidc/v3`, `golang-jwt/v5`, `gorilla/websocket`, `altcha-lib-go/v2`, zap (Go module: `github.com/SHXZ-OSS/Cast`)
- Frontend (`web/`): React 19, TypeScript 7, Tailwind CSS v4, shadcn/ui, Vite+ (`vp`), `altcha`, `qrcode.react`, `sonner`
- Android (`android/`): Kotlin, Jetpack Compose, Material 3 Expressive (`1.5.0`), `io.github.webrtc-sdk:android` (`org.webrtc.*`), OkHttp, built-in ALTCHA v2 solver, CameraX + ZXing, detekt 2.0

**Privacy**: This is an internal school repository. Do not share code or secrets externally.

## Domain Vocabulary & Invariants

| Concept | Code name | Meaning |
| --- | --- | --- |
| Receiver room | `cast.Room` | An online receiver browser session holding one 6-char cast code |
| Cast session | `cast.Session` | A 1:1 pairing between one sender WebSocket and one receiver room |
| Signaling hub | `cast.Hub` (`cast.Global`) | In-memory registry of online rooms (`rooms`) and sender sessions (`senders`) |
| Single RTC connection | `RtcSession` (Web) / `RtcTransport` (Android) | One 1:1 `RTCPeerConnection` (sender = Offerer, receiver = Answerer) running STUN + TURN ICE concurrency |
| Dynamic TURN credential | `rtc.ICEServers(identity)` | Short-lived coturn `use-auth-secret` HMAC-SHA1 credentials minted per session on `cast:accepted` |
| PoW challenge | `services/challenge` | Official ALTCHA v2 one-time proof-of-work gating unauthenticated sender endpoints |
| Android release | `services/apk` | Single overwritten APK stored at `<data_path>/updates/cast.apk` with metadata persisted in `config.json` |

**Invariants**:

1. **Fixed brand name**: The product name is hardcoded as `慧云快投`. Do not introduce a configurable site name.
2. **Single binary, no database, no Redis**: All cast room/session state stays in memory. Disk state under `server.data_path` (default `./data`) is limited to daily app logs (`logs/`), audit logs (`audit/`), and the latest overwritten Android APK (`updates/cast.apk`).
3. **Root Go module + `web/dist` embed**: `go.mod` and `main.go` live at the repository root. `web/` builds into `web/dist` (Vite default, no staging script), and `main.go` embeds `//go:embed all:web/dist` (never `all:web`).
4. **Strict 1:1 room model**: A `Room` holds at most one `Active` session and one `Pending` approval request (30 s timeout). Reject concurrent joins with `room_busy`.
5. **Single WebRTC transport**: Media uses one `RTCPeerConnection` with STUN + TURN ICE candidate racing (`host` / `srflx` / `relay`) and automatic ICE Restart recovery. Do not introduce secondary media servers or fallback transport protocols.
6. **Least-exposure TURN credentials**: Never issue TURN credentials in `room:ready`. Mint separate short-lived credentials for receiver (`r-<sessionID>`) and sender (`s-<sessionID>`) only inside `activateSessionLocked` (`cast:accepted`).
7. **Auth & role gating**: Only receivers (`/api/ws/receive`) and admins (`/api/admin/*`) require OIDC login (`HttpOnly` HS256 JWT cookie). Receivers require `allowed_roles` or `admin_roles`; admins require `admin_roles` (empty `admin_roles` denies by default when `auth.enabled == true`). Senders authenticate via 6-char cast code + ALTCHA v2 PoW.
8. **Debug login guard**: `GET /api/login` is registered only under `-debug` and requires `security.master_key` (`?secret=` or `Authorization: Bearer`). Never expose unauthenticated debug login UI in the frontend.
9. **APK update integrity**: Uploads must be validated server-side via pure-Go ZIP/AXML parsing (`package == android.package_name` and `versionCode >= current`). Downloads use `http.ServeContent` (`mtime`) without server-side SHA-256 hashing and are excluded from gzip and audit response buffering.
10. **No automated test suite**: This repository intentionally contains no test files. Do not create `*_test.go`, `*.test.ts`, or Android unit tests unless explicitly requested.

## Repository Structure

```text
.                               # Go module root (github.com/SHXZ-OSS/Cast)
├── main.go                     # Entry point, //go:embed all:web/dist, graceful shutdown
├── config/                     # config.json loading, CAST_* env overrides, atomic Android version update
├── logger/                     # Daily-rotated JSON app logs, JSONL audit logs, Gin writers, log readers
├── templates/                  # Standalone HTML error page template (with request_id)
├── types/                      # SessionUser, IceServer, Envelope, RoomSummary
├── utils/                      # RespondOK/Paginated/Success/Error, AppError, AES-GCM vault, URL/Cookie helpers
├── services/
│   ├── auth/                   # HS256 JWT HttpOnly Cookie issue/verify
│   ├── oidc/                   # OIDC Discovery cache, PKCE S256, allowed_roles / admin_roles matching
│   ├── challenge/              # Official altcha-lib-go/v2 challenge issue, verify, replay guard
│   ├── rtc/                    # STUN/TURN URL normalization & coturn HMAC-SHA1 credential minting
│   ├── apk/                    # Pure-Go ZIP/AXML parser & atomic updates/cast.apk storage
│   └── cast/                   # Hub, PeerConn, Room/Session lifecycle, signaling relay
└── api/
    ├── middlewares/            # BasePath, SecurityHeaders, Audit, OptionalAuth, ReceiverAuth, AdminAuth
    ├── handlers/
    │   ├── admin/              # status.go, logs.go, audit.go, android.go
    │   ├── auth/               # auth.go, oidc.go, debug.go
    │   ├── cast/               # challenge.go, room.go, ws.go
    │   ├── system/             # system.go (/api/ping, /api/system/info)
    │   └── spa.go              # Embedded index.html injection (__INITIAL_DATA__, <base>)
    └── routes/routes.go        # Route registration and middleware order

web/                            # Independent React + Vite+ app (builds to web/dist)
├── vite.config.ts              # Build, dev /api proxy + __INITIAL_DATA__ injection, Oxlint & Oxfmt config
├── pnpm-workspace.yaml         # Vite+ catalog & allowBuilds
└── src/
    ├── api/                    # client.ts, errors.ts, unwrap.ts, authEvents.ts, system/auth/admin.ts
    ├── contexts/               # WebsiteContext, AuthContext (BroadcastChannel logout), NoticeContext
    ├── services/               # signaling.ts, challenge.ts, media.ts, sdp.ts, rtc-{common,sender,receiver,stats}.ts, sender-{signaling,tracks}.ts
    ├── hooks/                  # useReceiverSession, useSenderSession, useMediaDevices, useElapsedTimer, useCopyText, usePageTitle, useColorScheme
    ├── router/                 # routes.ts (React.lazy + preload), AppRouter, AppShell, Layout, ReceiverGuard, AdminGuard
    ├── components/             # ui/, common/, shell/, receive/, send/, admin/
    ├── pages/                  # EntryPage, SendPage, ReceivePage, AuthErrorPage, admin/{SystemStatus,AppLogs,AuditLogs,AndroidUpdate}Page
    ├── styles/                 # theme.css (light/dark tokens), common & stage CSS
    └── types/ & utils/         # cast.ts, admin.ts, apkParser.ts, deviceName.ts, entryMode.ts, format.ts, storage.ts, cn.ts

android/                        # Native Android sender (com.shxzhy.cast, minSdk 26, compileSdk/targetSdk 37)
├── version.properties          # Semantic versionName (auto-derives versionCode + git label)
├── config.properties.example   # BuildConfig.SERVER_URL template (config.properties gitignored)
├── keystore.properties.example # Release signing template (keystore.properties gitignored)
├── detekt.yml                  # detekt 2.0 + ktlint-wrapper rules
└── app/src/main/kotlin/com/shxzhy/cast/
    ├── CastApp.kt              # Notification channels, startup APK cache cleanup, debug StrictMode
    ├── MainActivity.kt         # Main cast UI host, permissions/MediaProjection, silent startup update check
    ├── SettingsActivity.kt     # Settings, manual update check, Kite-style log export
    ├── data/                   # Protocol, CastPreferences, HttpClients, ChallengeSolver, SignalingClient, CastCodeParser, AppUpdater, CastLogs
    ├── rtc/                    # CastMediaEngine, RtcTransport, MediaCaptureController, ReusableScreenCapturer, CastCameraCapturer, SystemAudioCapturer, WebRtcSupport, SdpBitrate, CastForegroundService, CastController, CastNotification
    └── ui/                     # theme/, cast/, settings/, scanner/ (QrScannerDialog), update/ (UpdateDialog)
```

## Architecture

### Backend Startup & Request Flow

Startup order in `main.go`: `config.Load()` + `config.SetDebug()` → `logger.Initialize()` → `logger.InitializeAudit()` → `utils.InitializeVault()` → `fs.Sub(embeddedWeb, "web/dist")` → `routes.SetupRouter()` → periodic challenge cleanup goroutine → HTTP server. Shutdown stops HTTP first, closes all WebSocket peers (`castsvc.Global.CloseAll()`), then flushes/closes audit and app loggers.

Middleware order in `api/routes/routes.go`: `BasePathMiddleware` → `SecurityHeaders` → `gzip.Gzip` (excluding `/api/ws/` and `/api/app/android/download`) → `/api` group `AuditMiddleware` → per-route auth middlewares.

### WebSocket Signaling Protocol

- Receiver endpoint: `GET /api/ws/receive?require_approval=...&label=...` (requires `ReceiverAuthMiddleware`).
  - Server → Receiver: `room:ready`, `room:updated`, `cast:request`, `cast:request_cancelled`, `cast:accepted` (with session-scoped `ice_servers`), `signal:offer`, `signal:candidate`, `cast:meta`, `cast:ended`, `cast:error`, `pong`.
  - Receiver → Server: `room:set_approval`, `room:set_name`, `room:refresh_code`, `cast:approve`, `cast:reject`, `cast:kick`, `signal:answer`, `signal:candidate`, `cast:request_software_video`, `ping`.
- Sender endpoint: `GET /api/ws/send` (no OIDC auth; gated by `cast:join` ALTCHA v2 `challenge_payload`).
  - Sender → Server: `cast:join`, `cast:stop`, `signal:offer`, `signal:candidate`, `cast:meta`, `ping`.
  - Server → Sender: `cast:waiting_approval`, `cast:accepted` (with session-scoped `ice_servers`), `signal:answer`, `signal:candidate`, `cast:request_software_video`, `cast:rejected`, `cast:ended`, `cast:error`, `pong`.

### Android Threading & Media Lifecycle

- `CastMediaEngine` serializes all state transitions on `rtcDispatcher = Dispatchers.IO.limitedParallelism(1)` guarded by `stateMutex`. WebRTC callbacks and Compose UI only enqueue work; never mutate engine state on callback threads.
- `CastForegroundService` owns the active `CastMediaEngine`, `SignalingClient`, and network callback. `CastController` exposes `StateFlow<CastUiState>` and holds only a `WeakReference<VideoSink>` for preview rebinding.
- `ReusableScreenCapturer` keeps a single `MediaProjection` + `VirtualDisplay` alive across screen ↔ camera hot-switches. `SystemAudioCapturer` (API 29+) mixes non-blocking `AudioPlaybackCapture` 16-bit PCM into `JavaAudioDeviceModule.AudioBufferCallback`.

## Build & Run Commands

### Frontend (`web/`)

```bash
cd web
pnpm install               # Required before building
pnpm dev                   # Dev server on :5173 (proxies /api -> 127.0.0.1:3005)
pnpm format                # Format with Vite+ (Oxfmt)
pnpm lint                  # Lint with Vite+ (Oxlint)
pnpm lint:fix              # Auto-fix lint issues
pnpm typecheck             # tsc --noEmit (app + tsconfig.node.json)
pnpm build                 # Typecheck + production build to web/dist/
```

### Backend (repo root)

Build `web/` first so `web/dist/` exists for `//go:embed all:web/dist`.

```bash
go run . -debug            # Development (debug logs to stdout, registers /api/login)
go run .                   # Production mode (reads config.json)
gofmt -l .                 # Must output nothing
go vet ./...
golangci-lint run          # Uses root .golangci.yml (v2.15)
go build -trimpath -ldflags="-s -w" -o cast .
```

### Android (`android/`)

```bash
cd android
cp config.properties.example config.properties       # Optional for debug
cp keystore.properties.example keystore.properties   # Required for signed release

./gradlew detekt                  # Report-only detekt + ktlint-wrapper
./gradlew detekt --auto-correct   # Auto-fix Kotlin formatting
./gradlew lintDebug               # Android Lint (must pass with 0 errors)
./gradlew assembleDebug           # com.shxzhy.cast.debug
./gradlew assembleCanary          # com.shxzhy.cast (debuggable + release serverUrl)
./gradlew assembleRelease         # com.shxzhy.cast (R8 minify + shrinkResources)
```

## Key Development Rules

### Backend

- **Response helpers**: Always use `utils.RespondOK`, `utils.RespondOKWithCache`, `utils.RespondPaginated`, `utils.RespondSuccess`, or `utils.RespondError` (`utils/response.go`, `utils/pagination.go`). Never call `c.JSON(200, gin.H{...})` directly. JSON responses always return HTTP 200 with business status in `code`; `Accept: text/html` errors return real HTTP status HTML pages; both set `X-Cast-Error`.
- **Context & config**: Read the authenticated user via `middlewares.GetUserFromContext(c)` and config via `config.Get()`. Never read raw context keys or cache `config.Get()` at package scope.
- **Audit safety**: Audit logs record `username` (not `sub`), skip `GET /api/admin/status`, skip request body capture on `multipart/form-data` / `/api/admin/android/upload`, and skip response buffering on `/api/app/android/download`.
- **Room detail API**: `GET /api/admin/status` returns only the lean `ListRooms()` summary; full room/session diagnostics load on demand via `GET /api/admin/rooms/:code`.

### Frontend

- **API client & errors**: All HTTP calls go through `web/src/api/client.ts` (`ApiError` / `RawResponseError` + `unwrap.ts`). Never bypass `api/client.ts` with ad-hoc `fetch` calls that ignore `base_path` or 401 broadcasting.
- **Permission timing**: Never call `getUserMedia` on `/send` page mount just to enumerate device labels; defer device enumeration to explicit settings/refresh actions (`useMediaDevices.ts`).
- **React effects**: Satisfy `react/set-state-in-effect` — never invoke synchronous `setState` helpers directly inside `useEffect`; use event handlers or reload tick state with inline async `.then()` chains and `AbortController`.
- **Receiver offline UX**: On WebSocket disconnect and reconnect retries, keep the QR/code blurred with the restrained offline overlay (`ReceiverStandby.tsx` + `isOffline`) without flickering.
- **Admin routing**: Keep admin sections as independent lazy routes (`/admin/status`, `/admin/app-logs`, `/admin/audit-logs`, `/admin/android`) under `AdminGuard`, not query-param tabs.

### Android

- **WebRTC SDK**: Import `org.webrtc.*` directly from `io.github.webrtc-sdk:android`.
- **Shared HTTP clients**: Always use `HttpClients.http` / `HttpClients.download` / `HttpClients.webSocket`. Never instantiate per-session `OkHttpClient` instances.
- **Material 3 Expressive UI**: Keep settings rows flat and segmented (`SettingsComponents.kt`), compact single-row `TopAppBar`, `CastTypography` (`Type.kt`) with crisp sizes, flat update dialogs without nested cards (`UpdateDialog.kt`), and concise Chinese copy with no filler subtitles.
- **Foreground service types**: Compute `FOREGROUND_SERVICE_TYPE_MICROPHONE` only from actually active audio capture (mic permission + enabled, or active screen system audio), never from inactive preferences.

## Code Style & Logging

- **Comments**: Keep comments short and direct (module/function purpose only), written in Chinese to match the codebase.
- **Go**: Effective Go, `gofmt`, `.golangci.yml` (0 issues). JSON tags use `snake_case`. Handle every error explicitly.
- **TypeScript**: Strict mode, no `any`, `import type` for type-only imports, `PascalCase` components/types (no `I` prefix), `camelCase` functions/vars. Formatting and linting live in `web/vite.config.ts`.
- **Kotlin**: Follow `android/detekt.yml` and Android Lint (0 errors). Guard API 29+/30+ calls explicitly with `Build.VERSION.SDK_INT`.
- **Logging**: Go uses `logger.Debugf/Infof/Warnf/Errorf` (`CastHub` connection lifecycle stays at `Debugf` to avoid log noise). All user-facing UI strings and logs are in Chinese.

## Commit Message Format

Always use Conventional Commits for commits and PR titles:

```text
<type>(<scope>): <subject>
```

Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`, `ci`, `build`, `revert`.

## Security Requirements

1. Never commit secrets or local configs (`config.json`, `android/config.properties`, `android/keystore.properties`).
2. Never weaken `ReceiverAuthMiddleware`, `AdminAuthMiddleware`, ALTCHA v2 PoW verification, or `-debug` `master_key` verification.
3. Never log or return raw secrets (`master_key`, `turn_auth_secret`, OIDC `client_secret`, JWT values).
4. Always validate APK uploads server-side via AXML parsing (`services/apk`) and validate OIDC `next` redirects via safe same-origin checks.
5. Never use weak crypto (`MD5`/`SHA1`) for security purposes, except coturn's protocol-mandated HMAC-SHA1 ephemeral TURN credential derivation in `services/rtc/rtc.go`.
6. Keep cleartext HTTP disabled in Android Release builds.

## Important Constraints

- **No test files**: Do not create or run automated test suites unless explicitly requested.
- **No dead code or legacy shims**: Remove obsolete protocol fields, compatibility fallbacks, and unused helpers immediately.
- **No unverified claims**: Only report checks as passing after actually running them.
- **Do not assume classroom display hardware**: Avoid hardcoding UI copy that assumes the receiver is specifically an "大屏" or "展台".

## Validation Before Commit

Run all applicable checks and confirm zero uncommitted formatting changes (`pr-check.yml` enforces all three stacks):

1. Frontend: `cd web && pnpm format && pnpm lint && pnpm typecheck && pnpm build`
2. Backend: `gofmt -l . && go vet ./... && golangci-lint run && go build ./... && go mod tidy`
3. Android: `cd android && ./gradlew detekt --auto-correct && ./gradlew lintDebug && ./gradlew assembleRelease`

## Documentation

- `README.md`: Concise Chinese project overview, stack, quick start, doc index, and check commands.
- `CONTRIBUTING.md`: Primary Chinese architecture & developer guide; keep in sync when adding endpoints, config fields, or client capabilities.
- `AGENTS.md`: English AI-collaborator instructions (referenced by `CLAUDE.md` and `GEMINI.md` via `@AGENTS.md`).
- Do not add a `docs/` directory or leave scratch design docs in the repository.
