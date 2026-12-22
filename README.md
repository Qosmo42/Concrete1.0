# 慧云快投 (Cast)

面向教室与会议室场景的轻量化无线投屏系统。单二进制 Go 服务端内嵌前端资源并驻留内存运行，配合 Web 与 Android 原生发射端，通过单条 1:1 WebRTC 连接实现局域网直连优先、coturn TURN 动态凭据中继兜底的低延迟投屏。

## 技术栈

- **服务端（根目录）**：Go 1.27、Gin、go-oidc/v3、golang-jwt/v5、gorilla/websocket、altcha-lib-go/v2、zap
- **前端 (`web/`)**：React 19、TypeScript 7、Tailwind CSS v4、shadcn/ui、Vite+ (`vp`)、altcha、qrcode.react
- **Android 发射端 (`android/`)**：Kotlin、Jetpack Compose、Material 3 Expressive (`1.5.0`)、webrtc-sdk (`io.github.webrtc-sdk:android`)、OkHttp、内置 ALTCHA v2 求解器、CameraX + ZXing、detekt 2.0

## 代码结构

```text
.          Go 服务端根目录（go:embed all:web/dist 内嵌前端）
web/       React 前端（接收端、Web 发射端、管理后台）
android/   Android 原生发射端（com.shxzhy.cast）
```

## 快速开始

需要 Go 1.27、Node.js 24+、pnpm 12；构建 Android 发射端还需要 JDK 21 与 Android SDK。

### 1. 配置文件

首次启动会自动生成 `config.json` 与随机 `security.master_key`，参考 [config.example.json](config.example.json) 配置 OIDC 与 STUN/TURN：

```json
{
  "auth": {
    "enabled": true,
    "issuer": "https://sis.example.edu.cn",
    "client_id": "your-client-id",
    "client_secret": "your-client-secret",
    "role_claim": "role",
    "allowed_roles": ["teacher", "class", "admin"],
    "admin_roles": ["admin"]
  },
  "rtc": {
    "stun_urls": ["stun:turn.example.edu.cn:3478"],
    "turn_urls": [
      "turn:turn.example.edu.cn:3478?transport=udp",
      "turn:turn.example.edu.cn:3478?transport=tcp"
    ],
    "turn_auth_secret": "your-coturn-static-auth-secret",
    "turn_credential_ttl_seconds": 7200
  }
}
```

OIDC 回调地址为 `https://<你的域名>/api/auth/oidc/callback`。

### 2. 开发模式

```bash
# 终端 1：启动后端（仓库根目录，默认监听 3005）
go run . -debug

# 终端 2：启动前端开发服务（默认 http://localhost:5173）
cd web
pnpm install
pnpm dev
```

调试模式（`-debug`）下可凭 `config.json` 中的 `security.master_key` 获取本地登录会话：

```text
GET /api/login?secret=<security.master_key>&username=admin&name=管理员&role=admin&next=/receive
```

### 3. 生产单二进制构建

```bash
cd web
pnpm install --frozen-lockfile
pnpm build          # 产物输出至 web/dist

cd ..
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o cast .
./cast -config config.json
```

> 浏览器调用屏幕捕捉（`getDisplayMedia`）与摄像头/麦克风（`getUserMedia`）需要安全上下文（HTTPS 或 `localhost`）。生产环境建议前置反向代理并开启 WebSocket 转发与 `X-Forwarded-Proto: https`。

### 4. Android 发射端构建

`android/config.properties` 与 `android/keystore.properties` 均已 gitignore。缺失时 `debug` 构建仍可使用内置默认值；自定义服务器地址或打 `release` 包请从模板复制填写：

```bash
cd android
cp config.properties.example config.properties
cp keystore.properties.example keystore.properties

./gradlew assembleDebug    # com.shxzhy.cast.debug
./gradlew assembleCanary   # com.shxzhy.cast（可调试 + 生产服务器地址）
./gradlew assembleRelease  # com.shxzhy.cast（R8 混淆与资源压缩）
```

## 文档

- [CONTRIBUTING.md](CONTRIBUTING.md)：开发环境、架构与分层、后端 / 前端 / Android 开发规范、提交检查与安全要求。
- [AGENTS.md](AGENTS.md)：面向 AI 协作者的领域不变量、关键边界与验证命令。

## 编译与检查

```bash
# 前端
cd web && pnpm format && pnpm lint && pnpm typecheck && pnpm build

# 后端（仓库根目录）
gofmt -l . && go vet ./... && golangci-lint run && go build ./...

# Android
cd android && ./gradlew detekt && ./gradlew lintDebug assembleDebug assembleRelease
```

## 许可证

本项目基于 [MIT License](LICENSE) 开源。

