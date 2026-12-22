# STATUS.md — 项目进度单（跨会话交接基线）

## 当前阶段
- **商业化第 1~2 阶段全部完成**：核心桥接层、OneBot v11 全生态兼容、`filehelper` 真机全链路实测、**Linear / Vercel 工业级视觉与微动效重构（3 轮真机截图闭环精修）**、**精细化运营控流引擎**（群聊 `@`/关键词触发、60s 滑动窗口限流、跨午夜安静时段）、**Windows 开机自启 + 无黑框后台启动器 + 一键绿色发行打包**均已完成并通过 **35 项全离线自动化测试**。

## 运行环境参考
- **操作系统 / Python**：Windows，Python 3.11+（已在 Python 3.14 + `aiohttp` + `pytest` 验证）。
- **`agent-wechat`**：v4.12.0+（`wx` CLI），默认本地服务 `http://127.0.0.1:6174/v1`（留空账号 ID 自动选择首个登录账号）。
- **本地作用域 Token 文件**：`data/agent_wechat_token.txt`（已加入 `.gitignore` 绝不入库，建议仅授予 `read/media/send` 权限）。
- **AstrBot**：v4.30+，默认启用 `aiocqhttp` 反向 WebSocket `ws://127.0.0.1:6199/ws`（推荐开启 `reply_with_quote` 与 `segmented_reply`）。
- **已验证兼容的典型插件生态**：
  - `astrbot_plugin_reply_merge`（思维链消息防抖）
  - `meme_manager`（表情包管理器）
  - `AstrBot` 系统内置指令
- **默认安全策略（`data/config.json`）**：默认开启 `filehelper_sandbox: true`、`group_mode: whitelist`、`private_mode: whitelist`、`private_whitelist: ["filehelper"]`，防止首次接入误发消息给真实好友和群。

## 仓库文件结构
- 核心包 `wechat_onebot/`：
  - `config.py`：配置与环境变量/CLI 解析
  - `store.py`：SQLite WAL 双表 `entity_map`（分号段）与 `msg_map`（含 `server_id`、历史查询与去重）
  - `backend.py`：抽象 `WeChatBackend` + `HttpWeChatBackend`（503 重试、SSE cursor 续接、`202 queued` 轮询与延迟投影兜底、`/image` 404 回退 `/media`、`thread_messages` 历史拉取）
  - `protocol.py`：OneBot v11 / NapCat 双向翻译（`type=49/appMessageType=57` 原生引用、`srv:` 历史引用、图片魔数后缀嗅探、`file`/`share` 原生支持、`face`/`mface`/`markdown`/`json`/`music`/`contact`/`dice`/`rps`/`record`/`video`/`poke` 适配降级）
  - `onebot_ws.py`：反向 WebSocket 客户端（`X-Self-ID`、`lifecycle/connect`、心跳、断线退避重连）
  - `bridge.py`：核心编排、30+ OneBot Action 实现与兜底、`filehelper` 自发防回环、群成员查询兜底、可插拔热策略与实时抓包钩子
  - `policy.py` + `guard.py`：访问策略（黑名单 > 沙盒 > 白名单）+ 精细化控流引擎（跨午夜安静时段、群聊 `@`/关键词触发、60s 滑动窗口防刷屏限流、`filehelper` 豁免）
  - `autostart.py`：Windows 当前用户注册表（HKCU）开机自启读写（免管理员权限）
  - `runtime.py`：`BridgeRuntime`（`data/config.json` 原子持久化、自动 12 份历史快照回滚、脱敏导入导出、脱敏诊断包、媒体缓存清理、热更新控流规则）
  - `web_ui.py` + `webui/`（`index.html`、`app.css`、`app.js`、`favicon.svg`）：Linear / Vercel / Emil Kowalski 级浅/暗双主题 Web 控制台（弹性滑块、鼠标微光、数字滚轴、列表降噪、URL Hash 路由与热更新）
- 启动与发行脚本：
  - `启动管理面板.bat` / `start_gui.ps1` / `run_gui.py`（自动检测旧版进程热替换 + 自动打开浏览器）
  - `run_tray.pyw`（Windows 无黑框静默后台启动与单实例保护）
  - `build_release.ps1`（全量测试验收 + 排除私密数据的一键绿色 ZIP 发行打包）
  - `run_bridge.py` / `start_filehelper_bridge.ps1`（纯 CLI 无头模式）
  - `README.md`、`LICENSE`（MIT）、`.gitignore`、`pyproject.toml`、`requirements.txt`、`.github/workflows/ci.yml`
- 全离线测试套件 `tests/`（**35 passed, 0 warnings**）：
  - `conftest.py`、`test_acceptance_part1.py`（1~4）、`test_acceptance_part2.py`（5~8）、`test_live_compat.py`（9~13）、`test_onebot_ecosystem.py`（14~16）、`test_web_gui.py`（17~18）、`test_commercial_ux.py`（9 项体验测试）、`test_guard_and_system.py`（8 项控流与开机自启测试）

## 已实测验证项
- **自动化测试**：`python -m pytest tests -v` → **35 passed, 0 warnings**。
- **真机 `filehelper` 实测（严守未骚扰任何真实好友/群）**：
  - 内置指令 `/sid`、双向原生引用回复、「思维链消息防抖」合并、「表情包管理器」发图（PNG/JPG/GIF）、入站 PNG `/media` 落盘、`get_friend_msg_history` 历史拉取、`share` 原生链接卡片、`upload_private_file` 文件附件发送、非白名单硬拦截，全程 0 报错、0 重复、0 回环。
  - Web GUI 实测：`http://127.0.0.1:6188` 首页 200 OK、一键自检 5/5 通过、成功拉取 15 个真实群聊和 32 个私聊联系人。
- **未做真机测试的项（如实记录）**：未向真实微信群发送真机测试消息（按用户要求“不测试”）；群聊逻辑与 `@` 双向闭环均通过静态复核与 18 项离线自动化测试。

## 下一步可选方向（商业化第二阶段迭代）
1. **桌面常驻与开机自启**：增加 Windows 系统托盘小图标（右键快速暂停/打开面板/退出）和一键开机自启开关，彻底告别黑框窗口。
2. **多模态能力补全**：接入 `agent-wechat` 原生语音与 MP4 视频收发，补齐聊天体验最后一块拼图。
3. **多账号与一键绿色发行版**：支持多微信号配置切换，并打包成无需配 Python 环境的单文件夹/安装包商业发行形态。
