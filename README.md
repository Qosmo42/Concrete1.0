# Keqing

## TL;DR

公司禁用 Claude Code 或 Codex CLI 的远程控制时，通过 Slack MCP 远程收发信息。

『劳逸结合是不错，但也别放松过头。』

『你愿意……陪我一起加班吗？』

## 选择客户端

在仓库目录运行 `./init.sh`，输入 `1` 选 Claude Code，输入 `2` 选 Codex CLI，输入 `3` 或**直接回车**初始化两者。也可以用下表的命令跳过菜单。分开安装会保留已配置的另一个客户端。

| 客户端 | 初始化 | 只读检查 | 发送一条测试消息 |
|---|---|---|---|
| Claude Code | `./init.sh --claude` | `./init.sh --check-claude [DIR]` | `./init.sh --test-claude [DIR]` |
| Codex CLI | `./init.sh --codex` | `./init.sh --check-codex [DIR]` | `./init.sh --test-codex [DIR]` |

初始化后新开终端或执行 `source ~/.bashrc`（Zsh 用 `source ~/.zshrc`），再启动新会话。

在本地 Codex CLI 或 Claude Code 启动时加 `--enable-keqing`，将事件通知作为回复发到项目指定的 Slack thread。两个客户端共用项目目录下的 `.keqing-ts`，各自使用独立的发送方式。普通启动不会发送消息。

已有的 `.keqing-ts` 可以直接复用。检查和测试默认从当前目录向上查找最近的 `.keqing-ts`，也可以传入项目目录 `DIR`。只有测试命令会立即向目标 thread 发送消息。

**Slack 前缀**按本机时间选择。每天 00:00 至 07:59 使用 `[Ganyu]`，08:00 至 23:59 使用 `[Keqing]`。两个客户端每次发送通知或测试消息时都重新判断，同一会话跨过午夜或早上 8 点会自动切换。终端日志保留项目名 `[Keqing]`。

**接收 Slack 回复默认关闭。** 两个客户端都支持 `--enable-keqing --listen-on-slack [秒数]`。新建或恢复会话后，先在终端完成一轮对话。计时从首条成功的结束通知开始，默认每 600 秒检查一次，最短间隔 60 秒。同一用户目录下，Claude Code 和 Codex CLI 共用 `~/.cache/keqing` 的监听锁。同一个 thread 同时只能有一个监听会话，退出后可换客户端。

## Codex CLI

| 事件 | 默认消息 |
|---|---|
| `Stop` | ✅ 主机名、会话名、本轮结束及最后一条回复正文 |
| `PermissionRequest` | 🔐 主机名、会话名、请求授权的工具名，不含工具参数 |
| `UserPromptSubmit` | 仅在监听模式下记录新一轮开始，暂停监听，不发送输入内容 |

### 初始化

需要 Bash 或 Zsh、Python 3.7+、登录 ChatGPT 的本地 Codex CLI，以及已连接的 [Slack 官方插件](https://chatgpt.com/plugins/slack)。两个事件都在 Codex CLI 0.179.0 上通过了真实 Slack thread 试发。Codex 版不需要 Claude Code、自建 Slack App 或单独保存 Slack Token。

**首次使用插件**时，在普通终端运行 `codex plugin add slack@openai-curated-remote`。打开 [Slack 插件页面](https://chatgpt.com/plugins/slack)，确认选择了与 Codex 相同的 ChatGPT 工作区，点击 **Connect** 并授权。已经安装和连接过可以跳过这一步。

**安装或更新 Keqing** 时，在本仓库目录执行以下命令，把 `~/project1` 换成目标项目目录。

```bash
./init.sh --codex
source ~/.bashrc                    # Zsh 用 source ~/.zshrc，或新开终端

# 已给同一项目配置过 .keqing-ts 时跳过下一行
./init.sh --link 'https://xxx.slack.com/archives/D0123ABCD/p1763500000123456' ~/project1
./init.sh --check-codex ~/project1   # 只读检查，不发消息
cd ~/project1
codex --enable-keqing
```

首次启动后，输入 **`/hooks`**，检查并信任调用本仓库 `keqing_codex.py` 的 `Stop` 和 `PermissionRequest`。接收 Slack 指令还需信任 `UserPromptSubmit`。更换安装目录或从旧版升级后，需要重新执行 `./init.sh --codex` 并复核信任状态。详见 [Codex Hooks](https://learn.chatgpt.com/docs/hooks)。

- `--codex` 将 shell 加载片段写入 `~/.bashrc` 和适用的 `~/.zshrc`，将三个命令 hook 合并到 `$CODEX_HOME/hooks.json`（默认 `~/.codex/hooks.json`）。可重复运行，保留其他 hook。请保留本仓库目录。
- `--link` 支持父消息和回复链接。启动时从工作目录向上寻找最近的 `.keqing-ts`，固定本次会话的目标。更改链接后需要重新启动。请核对终端显示的项目文件、channel 和 thread_ts，避免提交个人链接。
- `--check-codex` 校验本地 hook 定义、项目链接并通过插件读取工作区列表。它不验证发消息权限和 hook 信任。可选的 `./init.sh --test-codex ~/project1` 会立即向目标 thread 发送一条测试消息并打印回执链接。

### 日常使用

```bash
codex                              # 不发送
codex --enable-keqing              # 回车使用默认主机名和会话名
codex --enable-keqing -C ~/project1
codex --enable-keqing resume --last
KEQING_NO_ASK=1 KEQING_HOST=gpu01 codex --enable-keqing
KEQING_CODEX_DETAILS=0 codex --enable-keqing  # 只发状态，不附带回复正文
KEQING_CODEX_DETAILS=1 codex --enable-keqing  # 额外发送授权请求的工具参数
```

会话名只用于 Slack 消息，默认为项目目录名。非交互运行、`exec`、`resume` 等使用默认值。`KEQING_DISABLE=1` 或 `--disable-keqing` 可关闭本次通知。启用时自动添加 `--no-daemon`，避免不同终端复用通知目标。仅支持从加载了 shell 函数的本地终端启动。

启用 Keqing 后默认附带本轮最后一条回复（`KEQING_CODEX_DETAILS=reply`）。回复和工具参数可能含有敏感内容，请事先确认 Slack 目标。没有回复正文时只发状态。超过 3900 字符的消息会截断。用自己的身份回复自己的 DM 时，Slack 可能不会推送提醒。

### 从 Slack 发起 Codex 下一轮

监听默认关闭。仅在本地交互式会话中同时传入 `--enable-keqing` 和 `--listen-on-slack` 才会接收回复。可在后面指定整数秒数，最小为 60，默认 600。需要支持 [`codex queue`](https://learn.chatgpt.com/docs/developer-commands?surface=cli#codex-queue) 的 CLI，已用 0.179.0 验证。

```bash
codex --enable-keqing --listen-on-slack          # 每 10 分钟检查一次
codex --enable-keqing --listen-on-slack 60       # 每分钟检查一次
codex --enable-keqing --listen-on-slack 120 resume --last
codex --enable-keqing --listen-on-slack -- '检查当前改动'  # 用 -- 分隔初始提示词
```

**试用时**请先确认 `/hooks` 中的三个 hook 已信任，在终端发一条消息，等本轮结束通知出现在 Slack 后，直接在同一 thread 下用自己的账号回复文字。保持终端开着，下一次轮询时 Keqing 会把回复交给原会话。Codex 处理队列可能还需几秒钟。

- **接收范围**从本次启动后第一条成功的 `Stop` 通知开始。只接收 Slack 插件当前登录账号发出的新文本回复，跳过根消息、其他账号、应用、机器人、已编辑消息以及以 `[Keqing]` 或 `[Ganyu]` 开头的消息。多条回复按时间去重、合并为一轮。建议每个会话使用单独的私人 thread。
- **轮询时机**为每次成功通知后等待指定间隔，无新消息时继续按间隔检查。终端或 Slack 开启新一轮时暂停，等这轮结束再恢复。等待期间不调用模型。读取失败时保留进度，入队结果超时时暂停，避免重复执行。
- **会话绑定**使用 Codex 会话 UUID。退出 Codex 后监听随之结束，重新启动时不会补执行旧消息。在终端内切换会话后需要重新启动监听。
- **权限**和在本地输入指令相同，不会自动批准工具授权请求。只在你愿意让 Slack 回复触发本机操作时开启。指令会进入 Codex 对话历史，调用 `codex queue` 时也会短暂出现在本机进程参数中。请勿发送密钥等敏感信息。

### 工作原理和排查

- Codex 0.179.0 直接使用 `mcp_tool` 时会把 Slack 回执当作 hook 控制指令解析，可能出现消息已发出却报告 hook 失败的情况。Keqing 使用 `command` hook，由 `keqing_codex.py` 启动临时的 [Codex app-server](https://learn.chatgpt.com/docs/app-server)，通过 `mcpServer/tool/call` 调用 `codex_apps` 的 `slack.slack_send_message`，并将回执转换成合法的 hook 输出。通知过程不发起模型回合。不要同时添加同一通知的 `mcp_tool` 配置，以免发送两次。
- `PermissionRequest` 异步发送，不替用户做审批决定。只有实际发起工具审批时才会触发。普通追问不会触发。需要交互审批时可运行 `codex --enable-keqing -a on-request`。退出时未完成的后台通知可能被取消。
- `Stop` 等待发送结果，避免 `codex exec` 退出时取消通知。插件调用超时为 20 秒，hook 上限为 25 秒。失败只提示，不会自动重试。若没有收到回执，请先查看 Slack thread，避免重复发送。
- 遇到 `USER_NOT_LOGGED_IN`，请在 ChatGPT 的 **Settings → Plugins → Slack** 中检查连接。若公司策略要求每次写入都确认，Keqing 会提示并停止本次发送。
- 试发成功但没有自动通知时，用 `type codex` 检查 shell 函数，确认启动参数包含 `--enable-keqing`，再用 `/hooks` 检查信任和启用状态。

## Claude Code

| 事件 | 消息 |
|---|---|
| Stop | ✅ Claude 本轮最后的输出 |
| PermissionRequest | 🔐 需要授权的工具和参数 |
| Notification | 🔔 MCP 需要你输入、后台会话等（不含 idle_prompt） |
| StopFailure | ❌ 本轮因 API 错误中断 |
| SessionStart | 🧹 仅在 `/clear` 后通知新会话 |

### 初始化

```bash
# 已经通过菜单初始化两者时可以跳过
./init.sh --claude
source ~/.bashrc                     # Zsh 用 source ~/.zshrc，或新开终端

# 已给同一项目配置过 .keqing-ts 时跳过下一行
./init.sh --link 'https://xxx.slack.com/archives/D0123ABCD/p1763500000123456' ~/project1
./init.sh --check-claude ~/project1   # 用实际发送通知的子进程核对 Slack 账号和 thread 读取权限

cd ~/project1 && claude --enable-keqing
```

Claude Code 需要在用户级安装 Slack 插件并授权，确保 `plugin:slack:slack` 已连接。旧命令 `./init.sh --check` 会通过 Claude 子进程读取当前 Slack 账号，无需项目链接。两种检查都不会发消息。需要确认写入权限时，`./init.sh --test-claude ~/project1` 会发一条固定测试消息。

```bash
claude plugin install slack@anthropic-plugin-directory   # 安装（内置插件市场）
# 然后在 Claude Code 里输入 /mcp → 选 plugin:slack:slack → Authenticate，在浏览器里授权
./init.sh --check                                        # 确认已连接
```

Claude Code 的 `command` hook 在事件发生时生成带前缀的正文，再从临时目录启动一个短时的 `claude -p` 子进程。它通过 `UserPromptSubmit` 的 `mcp_tool` 调用 Slack 插件，同时用另一个 hook 在模型处理前结束提交。正文只写入临时私有设置文件，子进程退出后清理。每条通知会增加一次 CLI 启动和 MCP 连接的耗时。发送失败时不会自动重试，未收到回执时请先检查目标 thread。

当多个 Slack 服务共存时，`/mcp` 显示的连接状态可能与通知子进程不同。Keqing 默认通过 [Claude 的独立 MCP 配置](https://code.claude.com/docs/en/cli-reference) 让该子进程只加载 [Slack 官方服务](https://docs.slack.dev/)，沿用 `plugin:slack:slack` 的 OAuth 授权。主会话和全局 MCP 配置不变。显式指定其他 `KEQING_MCP_SERVER` 时会沿用该服务的现有配置。

### 从 Slack 发起 Claude Code 下一轮

在本地前台交互式会话中运行以下任一命令。只使用 Claude Code 的 Slack 插件，无需启动 Codex。

```bash
claude --enable-keqing --listen-on-slack       # 默认 600 秒
claude --enable-keqing --listen-on-slack 60    # 每分钟检查一次
claude -c --enable-keqing --listen-on-slack 120
```

1. 等终端里第一轮对话结束，确认 Slack 收到了带前缀的回复。
2. 在同一个 thread 里用自己的账号发送一条新的纯文本任务，例如“请列出当前目录下的 Python 文件”。保持 Claude Code 运行。
3. 等待一个轮询间隔以及插件连接所需的几秒钟。终端会显示 `[Keqing] 收到 Slack 消息，原文见 Claude 回复开头`，Claude 会先引用收到的原文，再在原会话中处理任务并回发结果。

**工作方式**使用 Claude Code 的 [`asyncRewake` 后台 hook](https://code.claude.com/docs/en/hooks#run-hooks-in-the-background)，已在 2.1.340 验证。Claude 将收到的内容标为自动化任务。它能发起新一轮工作，**不能作为用户确认、回答待确认问题或批准权限请求**。请在终端处理这些交互。监听不支持 `-p` 和 `--bg`。

- **对话记录中的原文**：这类 hook 的输出只发给 Claude，终端只显示一行摘要。Keqing 让 Claude 在每轮回复开头用引用块列出 Slack 原文，结束通知因此也会带上这段引用。摘要文字由未公开的 `rewakeSummary` 字段设置（2.1.353 含此字段），不支持该字段的版本仍显示 `Stop hook feedback`。原文引用依赖 Claude 遵守提示，不能保证每次都出现。
- 通过 `slack_read_user_profile` 和 `slack_read_thread` 核对本人 ID、目标 thread 和消息时间。仅处理第一轮通知之后的本人回复，忽略 `[Keqing]` 和 `[Ganyu]`，按时间戳去重并合并多条回复。Claude 插件的文本格式可能不包含应用或编辑标记，建议使用专用私人 thread。
- 手动开始下一轮时，旧的监听会停止。本轮通知成功后重新计时。`/clear` 后请重启监听。退出终端时释放锁并清理临时状态。
- 插件读取失败时保留进度，下次轮询重试。输入 `! keqing` 可查看上次读取错误。若插件更新后返回格式无法校验，Keqing 不会提交来源不明的任务。

### 开关 Claude Code hooks

| 时机 | 操作 | 副作用 |
|---|---|---|
| 启动时 | `claude --enable-keqing` 启用；`claude`（等同 `claude --disable-keqing`）不加载 Keqing 的 hooks | 无 |
| 会话中，可以重启 | `/exit` 后运行 `claude -c --enable-keqing` 打开，或运行 `claude -c` 关闭；对话内容会接着上次 | 无 |
| 会话中，不想重启 | 在 Claude Code 输入框里输入 `! keqing off` 暂停、`! keqing on` 打开、`! keqing` 查看状态 | 见下 |

`! keqing off` 会将 `"disableAllHooks": true` 写入启动目录的 `.claude/settings.local.json`，并用 `KEQING_PAUSED` 标记这次改动。`! keqing on` 只撤销 Keqing 标记的暂停。

- 暂停会关闭**所有** hooks，并暂时隐藏自定义 statusLine。
- 开关从**下一轮**起生效。执行 `! keqing off` 的当轮回复仍会发到 Slack。
- 从同一目录启动的多个会话共用这个开关。下次在该目录启动 Claude Code 时会自动撤销遗留的暂停。

### 其他

- 使用 `python3 keqing_claude.py show ~/project1/.keqing-ts` 查看解析出的 channel / thread_ts 和生成的 hooks
- `KEQING_HOST=xxx` 改主机名默认值；`KEQING_NO_ASK=1` 不询问
- 只有在 shell 里运行 `claude --enable-keqing` 才会启用（IDE 插件启动的会话不会）；`KEQING_DISABLE=1` 时即使带了 `--enable-keqing` 也不启用

## 卸载与测试

`./init.sh --uninstall` 会删除两个客户端的 shell 加载片段和 Keqing 的 Codex hooks，保留项目链接与 Slack 插件。新开终端后生效。旧版保存的 `~/.config/keqing/slack-token` 不再读取，也不会自动删除。

运行代码分为三个模块。`keqing.py` 负责项目链接、消息格式、监听参数、会话锁、回复去重和 shell 配置。`keqing_claude.py` 管理 Claude Code 的 hooks、会话开关和 Slack MCP 调用。`keqing_codex.py` 管理 Codex CLI 的启动、hooks 及原生 Slack 插件调用。

使用 `python3 -m unittest discover -s tests -v` 运行离线测试。测试使用临时 HOME 和模拟的 Claude Code、Codex app-server 与 Slack 插件，不向 Slack 发送消息。
