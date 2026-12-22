# WeChat-OneBot Bridge

> **AI 生成声明 / 100% AI-Generated Project**
>
> 本项目（包括全部架构设计、Python 后端核心代码、零构建双主题 Web 管理控制台、自动化测试套件及文档）**由 AI 100% 生成**，在人工目标引导与验收下完成多轮迭代与自检。

轻量、零 Hook 的 **`agent-wechat` ↔ OneBot v11（NapCat 级伪装）** 协议桥接层，内置零构建、浅/暗双主题 **Web 管理控制台**。

让 **AstrBot** 及各类基于 **NapCat / OneBot v11** 生态编写的机器人插件（防抖、表情包、AI 对话、引用回复、文件/卡片推送等），**无需修改一行代码**直接接入微信。

> **合规与安全红线**：仅通过 `agent-wechat` 官方本地 HTTP API 与 SSE 事件流通信；不反编译微信、不做 DLL/内存 Hook、不模拟键鼠 UIA；默认锁定「文件传输助手 (`filehelper`) 沙盒模式」，绝不误发真实好友与微信群。

---

## 核心特性

### 1. NapCat 级 OneBot v11 协议伪装
- **纯数字 ID 物理分号段**：`self_id` 默认 `3800000001`、个人号 `1000000001+`、群号 `2000000001+`、自增整型 `message_id`，SQLite WAL 模式持久化（带历史查询联合索引），重启不漂移。
- **高可靠双向通道**：反向 WebSocket（`X-Self-ID`、`lifecycle/connect`、心跳、退避重连）、SSE `cursor` 断点续接去重、`202 queued` 异步发送轮询与延迟投影兜底、`/image` 404 回退 `/media`。
- **广泛插件生态兼容**：
  - 原生对接：私聊/群聊文本、群真 `@` / `@all`、双向微信原生引用回复、图片收发（PNG/JPG/GIF/WebP 魔数识别）、文件附件（`file` / `upload_*_file`）、原生链接卡片（`share`）、撤回闭环、历史消息查询（`get_group_msg_history` / `get_friend_msg_history`）、合并转发拆分与 `get_forward_msg` 缓存。
  - 无感降级与优雅兜底：`face`、`mface`、`markdown`、`json` 卡片、`music`、`dice`/`rps`、`record`/`video` 自动转可读内容；QQ 专属群管/戳一戳/精华/点赞/表态动作记日志返回合规响应，绝不断连、不崩插件。

### 2. 零构建浅/暗双主题 Web 管理控制台（单依赖 `aiohttp`，无需 Node）
- **访问策略与黑白名单热更新**：直接拉取微信群与联系人列表，支持关键字搜索、状态筛选、独立设置群/私聊模式（白名单 / 全部放行 / 黑名单）、全局黑名单、一键「`filehelper` 沙盒模式」及顶栏**一键暂停转发紧急熔断**，修改即时热生效，带未保存脏状态防覆盖保护与扩大范围二次确认。
- **精细化控流与触发规则**：
  - **群聊触发模式**：支持全部转发、仅 `@机器人` 或引用机器人触发、关键词触发。
  - **防刷屏限流**：单会话 60 秒滑动窗口限流（自动清理过期窗口防内存增长）。
  - **安静时段**：支持跨午夜时段拦截（如 `23:00` – `08:00`），`filehelper` 可永久豁免。
- **运维与自愈工具箱**：
  - **5 项一键链路与 OneBot 兼容自检** + `filehelper` 专属连通性探针测试。
  - **配置历史快照与一键回滚**（自动保留最近 12 份快照）、脱敏配置导入导出、保存前连接预检测。
  - **实时抓包与详情抽屉**：WebSocket 实时推送入站消息、Action 耗时、降级兜底与拦截记录；一键导出**自动脱敏诊断包**（隐藏密钥、用户路径与敏感 ID）。
  - **存储统计与媒体缓存清理** + **Windows 开机自启开关**（写入当前用户 `HKCU` 注册表，免管理员权限）与无黑框后台启动器 `run_tray.pyw`。

---

## 架构概览

```text
微信客户端 ──▶ agent-wechat (HTTP + SSE :6174)
                    ▲
                    │  HttpWeChatBackend / BridgeStore (SQLite WAL)
                    ▼
   wechat_onebot Bridge (+ AccessPolicy & GuardEvaluator) ──▶ Web 控制台 (http://127.0.0.1:6188)
                    ▲
                    │  Reverse WebSocket (OneBot v11 / NapCat :6199)
                    ▼
           AstrBot / OneBot 插件生态
```

---

## 快速开始

### 1. 安装依赖

```bash
pip install -r requirements.txt
```

### 2. 为 `agent-wechat` 创建本地作用域 Token

```bash
wx tokens create wechat-onebot-bridge --accounts <YOUR_ACCOUNT_ID> --scopes read --scopes media --scopes send
```

将生成的 Token 写入 `data/agent_wechat_token.txt`（或在 Web 控制台「配置与运维」页面填入）。

### 3. 启动 Web 管理控制台（推荐）

- **Windows 一键启动**：直接双击 `启动管理面板.bat`（或运行 `.\start_gui.ps1`），自动检测旧进程并弹出浏览器打开 `http://127.0.0.1:6188`。
- **Windows 无黑框后台运行**：双击或通过 `pythonw run_tray.pyw` 静默启动（日志输出至 `data/gui_background.log`）。
- **通用命令**：

```bash
python run_gui.py --web-host 127.0.0.1 --web-port 6188 --open-browser
```

如需局域网/远程访问，请务必启用管理口令：

```bash
python run_gui.py --web-host 0.0.0.0 --web-port 6188 --web-token <YOUR_ADMIN_SECRET>
```

### 4. 纯命令行无头模式

```bash
python run_bridge.py --allowed-threads filehelper --token <YOUR_TOKEN>
```

---

## OneBot v11 兼容矩阵

| 能力类别 | 接口 / 消息段 | 兼容级别 |
| :--- | :--- | :--- |
| 文本 / 引用 / 群 `@` | `send_*_msg`, `text`, `reply`, `at` (`all` & 成员) | 原生支持 |
| 图片 / 表情包 | `image` (`base64://`, `file:///`, 本地路径, `http(s)://`), `get_image` | 原生支持 |
| 文件与链接卡片 | `file`, `upload_*_file`, `get_file`, `share` | 原生支持 |
| 撤回与历史消息 | `delete_msg`, `*_recall`, `get_msg`, `get_*_msg_history` | 原生支持 |
| 合并转发 | `send_*_forward_msg`, `send_forward_msg`, `get_forward_msg` | 扁平转发 + 缓存 |
| QQ 特色段 | `face`, `mface`, `markdown`, `json`, `music`, `contact`, `dice`, `rps`, `record`, `video` | 可读降级 |
| QQ 专属查询与群管 | `get_group_at_all_remain`, `get_essence_msg_list`, `get_group_honor_info`, `set_group_*`, `send_poke`, `set_msg_emoji_like` 等 | 合规结构 / 优雅兜底 |

---

## 开发、测试与打包

```bash
pip install -e ".[dev]"
python -m pytest tests -v
```

所有 **35 项自动化测试**完全离线运行（本地回环 Mock HTTP/SSE/WS Server + 内存假后端），不会触碰真实微信账号或修改真实系统注册表。

一键生成不含私密数据的绿色发行压缩包（输出至 `dist/WeChat-OneBot-Bridge-Release.zip`）：

```powershell
.\build_release.ps1
```

---

## 致谢与开源协议

- 本项目为 **100% AI 生成作品**，请在使用前自行审查配置与访问策略，遵守当地法律法规及平台使用条款。
- 基于 [MIT License](LICENSE) 开源。
