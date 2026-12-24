# antigravity-codex-bridge

轻量级 **Antigravity ↔ Codex** 双 Agent 协作插件：让 **Antigravity** 保持完整的调研、分析、决策与复审主导权，将 **Codex** 封装为随叫随到的工程执行与独立审计搭档，并通过 **1:1 长期会话绑定** 复用上下文与 Prompt Cache。

## 设计理念

很多多 Agent 方案失败的原因，是用强硬 Hook 封杀了主 Agent 的工具权限、并堆砌复杂的审批状态机——结果简单排查变成十几分钟的跨端转发，还容易出现回退死锁。

本插件坚持四个极简原则：

1. **零 Hook 封杀**：不安装 `hooks.json`，Antigravity 保留全部原生工具（搜索、只读命令、文件阅读、MCP、画图、小改），实时调研与探索保持秒级响应。
2. **1:1 长期会话复用**：自动按 Antigravity `Conversation ID` 绑定同一个 Codex 线程，持续积累项目上下文与缓存，不在 Codex 列表里刷屏碎片会话。
3. **一次授权闭环，避免过度单测**：用户说「落地并上线」后，自动完成「Codex 复审方案并本地实现 → Antigravity 用原生 `git diff` 独立复审（含防 Mock 膨胀把关）→ 同线程提交发布与轻量线上自检」，不在两端反复弹窗确认。
4. **原生插件打包，零侵入、随时回退**：所有文件集中在单一插件目录 `~/.gemini/config/plugins/codex-bridge/`，不修改任何现有全局配置，UI 一键开关或删目录即可 100% 回退。

## 环境要求

- **系统**：macOS / Linux（使用 Python 标准库 `fcntl`，暂不支持原生 Windows）
- **Antigravity**：已安装并登录
- **Codex**：已安装并登录 OpenAI 账号，CLI 支持 `codex app-server --stdio`（优先自动检测 macOS ChatGPT 桌面版内置 Codex，其次检测 `PATH` 中的 `codex`）
- **Python 3.9+**：纯标准库，无需 `pip install` 任何依赖

## 快速安装

```bash
git clone https://github.com/LemonDatou/antigravity-codex-bridge.git
cd antigravity-codex-bridge
./install.sh
```

安装脚本会自动探测本机 `python3` 与 `codex` 路径，生成 `~/.gemini/config/plugins/codex-bridge/mcp_config.json`，并执行一次本地 MCP 握手自检。

安装完成后：
1. 在 Antigravity 的 **Plugins** 页面确认 **Codex Bridge** 已开启（如未立刻刷新，重启/刷新 Antigravity 一次）；
2. **新开一个 Antigravity 对话**，即可开始使用。

### 自定义模型 / 档位 / 路径

默认使用 `gpt-6.3-astra` 与推理档位 `max`。如果你的账号使用其他模型或自定义 CLI 路径，可在安装时通过环境变量覆盖：

```bash
# 使用其他模型与默认档位
CODEX_BRIDGE_MODEL="gpt-5.4" CODEX_BRIDGE_EFFORT="high" ./install.sh

# 跟随 ~/.codex/config.toml 默认模型（不强制锁定）
CODEX_BRIDGE_MODEL="" CODEX_BRIDGE_EFFORT="high" ./install.sh

# 指定 codex 可执行文件路径
CODEX_BRIDGE_BIN="/path/to/codex" ./install.sh
```

完整环境变量列表可执行 `./install.sh --help` 查看。

## 协作方式与 MCP 工具

插件仅暴露 **4 个 MCP 工具**（全部以 Antigravity `Conversation ID` 作为 `session_key`）：

| 工具 | 作用 |
|---|---|
| `run` | 启动或续接当前对话绑定的 Codex 线程（支持 `mode="write"\|"readonly"`、`effort`、`new_thread`、`thread_id`） |
| `wait` | 后台等待当前任务完成并自动唤醒回传结果（配置 `background: "always"`）；长回复自动落盘返回 `output_path` |
| `status` | 查看当前绑定线程的状态、实时进度、`codex://threads/<uuid>` 链接与摘要 |
| `cancel` | 向运行中的 Codex turn 发送 `turn/interrupt` 中断（不撤销已完成操作） |

### 典型「落地并上线」闭环

```text
你与 Antigravity 调研、讨论并定方案
        ↓  你说「落地并上线」
Antigravity ──run(mode="write")──▶ Codex（复用同一长期线程）
                                     ├─ 独立复审方案（有重大硬伤先停下回报）
                                     └─ 本地实现 + 按指定级别做最小验证（暂不提交）
        ◀────── wait 自动回传 ──────┘
Antigravity 原生 git status / git diff / read_file 独立复审
   ├─ 发现逻辑问题或多余 Mock/碎片单测 ──▶ 同线程 run 退回修正
   └─ 复审通过 ──▶ 同线程 run 执行 commit → push → 部署 → 轻量只读自检
        ↓
Antigravity 汇总最终结果
```

## 自定义分工规则

安装后可直接编辑 `~/.gemini/config/plugins/codex-bridge/rules/AGENTS.md` 调整你的团队/个人分工偏好（纯 Markdown，无 frontmatter，插件开启时自动生效、关闭时自动卸载）。

## 卸载与回退

任意方式均可零残留卸载：

- **Antigravity UI**：在 Plugins 页面关闭 **Codex Bridge** 开关（即时生效）
- **命令行**：
  ```bash
  ./install.sh uninstall          # 卸载插件，保留历史状态与输出文件
  ./install.sh uninstall --purge  # 卸载插件并清空本地状态与输出
  # 或直接删除目录：
  rm -rf ~/.gemini/config/plugins/codex-bridge
  ```

## License

[MIT](LICENSE)
