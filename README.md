# Gemini Web2API Pool

Convert **Google Gemini Web (`gemini.google.com`)** sessions into an OpenAI-compatible API server with multi-account round-robin pooling, per-account proxy routing, automatic cooldown failover, and thinking-level model mapping.

[中文说明](#中文说明) | [English](#english)

---

## English

### Features
- **OpenAI-Compatible Endpoints**: Supports `/v1/models`, `/v1/chat/completions` (SSE streaming & non-streaming), `/health`, and `/admin/reload`.
- **Multi-Account Pooling & Failover**: Uses `asyncio.Lock` round-robin scheduling across multiple Google accounts with automatic cooldown on errors.
- **Per-Account Proxy Isolation**: Assign a dedicated HTTP/SOCKS proxy per account in `accounts.json`, or fall back to `default_proxy`.
- **Real Web Model Discovery & Reasoning Levels**: Exposes `gemini-neon`, `gemini-helium`, and `gemini-auto` with `-low`, `-medium`, and `-high` variants.
- **Full Cookie String Support**: Accepts the full `Cookie:` header directly to avoid 401 authentication issues caused by partial cookies.

### Quick Start
1. Install **Python 3.10+**.
2. Create a virtual environment and install dependencies:
   ```bash
   python -m venv .venv
   .venv\Scripts\pip install -r requirements.txt
   ```
3. Copy `config.example.json` -> `config.json` and `accounts.example.json` -> `accounts.json`.
4. Log in to `https://gemini.google.com/` in your browser, open DevTools (`F12` -> Network -> filter `batchexecute` -> Request Headers -> copy full `Cookie` value), and paste it into `cookie_str` in `accounts.json`.
5. Run `python server.py` (or double-click `start.bat` on Windows).

### Security Notice
Never commit `accounts.json` or `config.json`. Your browser cookies grant full session access to your Google account.

---

## 中文说明

### 核心特性
- **标准 OpenAI 兼容协议**：提供 `/v1/models`、`/v1/chat/completions`（流式/非流式）、`/health` 状态监控与 `/admin/reload` 热重载。
- **多账号异步轮询与冷却**：多账号并发分流，单号遇到限流或异常自动进入冷却并无缝切换下一个可用账号。
- **单号独立代理分流**：支持在 `accounts.json` 中为每个账号单独指定 HTTP/SOCKS 代理端口，降低多号关联风险。
- **网页真实模型与推理档位**：自动发现网页端可用模型（`gemini-neon` / `gemini-helium` / `gemini-auto`）并映射 `low` / `medium` / `high` 档位。
- **整行 Cookie 注入**：支持直接粘贴浏览器请求头里的完整 `Cookie:` 字符串，并自动开启临时无痕会话（`temporary_chat`）防止污染网页历史。

### 快速启动
1. 安装 **Python 3.10+**。
2. 创建虚拟环境并安装依赖：
   ```bash
   python -m venv .venv
   .venv\Scripts\pip install -r requirements.txt
   ```
3. 将 `config.example.json` 复制为 `config.json`，`accounts.example.json` 复制为 `accounts.json`。
4. 在浏览器登录 `https://gemini.google.com/`，按 `F12` -> 网络 -> 筛选 `batchexecute` -> 复制请求标头里的完整 `Cookie:` 值填入 `accounts.json` 的 `cookie_str`。
5. 运行 `python server.py`（Windows 可双击 `start.bat`）。
