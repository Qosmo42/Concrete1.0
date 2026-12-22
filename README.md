# Knowledge 客户端

Tauri 2 + React + TypeScript 的 Windows 桌面客户端空壳。

## 目录

- `client/`：React + TypeScript 前端、路由与状态定义
- `src-tauri/`：Rust/Tauri 原生应用壳
- `docs/`：客户端页面范围与技术说明
- `backend/`：FastAPI 后端、PostgreSQL 数据模型、处理任务、检索与问答服务，详见 [后端开发说明](./backend/README.md)

## 环境要求

- Node.js 20 或更高版本
- Rust stable（包含 Cargo）
- Microsoft Edge WebView2 Runtime
- Windows C++ 生成工具（Visual Studio Build Tools，Desktop development with C++）

本机 PowerShell 若禁止执行 `npm.ps1`，请使用下文的 `npm.cmd`，无需修改执行策略。

## 首次安装

```powershell
cd client
npm.cmd install
```

## 启动 Web 前端

```powershell
cd client
npm.cmd run dev
```

浏览器访问 `http://localhost:1420`。

## 启动后端

后端采用 FastAPI、SQLAlchemy、PostgreSQL 和 pgvector。建议使用 Python 3.11 或 3.12。

```powershell
cd backend

python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"

Copy-Item .env.example .env

.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m app.server --reload
```

Windows 也可以运行 `backend\scripts\start-api.ps1 -Reload`。正式 API 入口会在
Windows 上把 Selector 事件循环工厂交给 Uvicorn；Linux/macOS 保留 Uvicorn
默认事件循环选择。

## 启动 Windows 桌面空壳

```powershell
npm.cmd run tauri dev
```

首次运行会下载并编译 Rust 依赖，耗时通常明显长于后续启动。

默认联调服务为 `http://127.0.0.1:8000`，也可以在启动前覆盖：

```powershell
$env:PKB_API_BASE_URL = "http://127.0.0.1:8000"
npm.cmd run tauri dev
```

录音与上传流程见 [`docs/D2_AUDIO_INTEGRATION.md`](docs/D2_AUDIO_INTEGRATION.md)。

## 构建检查

```powershell
cd client
npm.cmd run build
cargo check --manifest-path ../src-tauri/Cargo.toml
```

录音状态统一定义在 `client/src/domain/recording.ts`：
`recording`、`paused`、`sealed`、`uploading`、`processing`、`ready`、`failed`。
