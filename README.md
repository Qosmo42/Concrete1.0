# dsh-minecraft-agent

在 DeepSeek Harness（DSH）里玩 Minecraft：一个常驻的 bot 加入你的 Fabric 服务器并替你干活，而且**当有人在游戏里说话时，AI 会在下一次行动时看到它**。

这个包提供 `minecraft` 工具。真正的 bot 是随包附带的 `mc-agent` 进程（Node + mineflayer）；插件负责**启动/监视进程、转发动作，以及把游戏内聊天附加到工具结果上**。

模型的思考完全由前台主会话完成——插件**没有**第二个 agent 循环，也不会独立调用模型。只有一份记忆、一个上下文，行为可观察。

## 功能

```
You (in DSH) → minecraft tool → plugin → mc-agent → Minecraft server
                                             ↓
                                    the in-game "DeepSeek" bot
```

两种运行方式：

- **游戏内聊天（被动监听）：** 每当玩家说话，消息都会附加在工具结果上送达主会话——AI 不会因为正在挖矿而错过它。
- **自主行动：** AI 在自己的回合中通过 `minecraft` 工具驱动 bot；简短的思考链，连续行动。

## 聊天是如何送达 AI 的（重要）

这里**没有"查看聊天"的命令**。玩家消息由 `mc-agent` 的 `messaging.js` 附加到**工具调用**上：

| AI 当时在做什么 | 会发生什么 |
|---|---|
| 正在执行快速工具（`pos` / `scan` / `inv` …） | 消息被附加到结果上 |
| 正在执行慢速工具（`mine` / `chop` / `smelt` …） | 当前步骤完成后，以"进度 + 消息"停止 |
| 即将调用快速工具 | 正常运行，消息被附加 |
| 即将调用慢速工具 | **跳过该工具**，只返回消息 |

`goto` / `follow` / `wait` / `sleep` 会立即被打断（250 毫秒内）——它们没有"当前步骤"的概念。

系统事件（加入/离开/死亡/成就）也会送达，但只是顺带传递，不会打断行动。

**关键结论：** 如果 AI 从不调用工具，消息就永远不会到达。因此工具描述里包含一条硬性规则——当主人在线时，不要结束回合；空闲时用 `wait` 保持监听。

## 在另一台电脑上安装

这个包包含**两部分**：

```
dsh-minecraft-agent/
├── lib/index.js       ← DSH 插件后端（提供 minecraft 工具）
├── lib/client.js      ← 设置页面（"Config"卡片）
├── lib/setup.js       ← 一键安装（服务器 / 依赖 / ops）
├── agent/             ← bot 进程（mc-agent，Node + mineflayer）；仅含源码
├── cordis.patch.yml
├── package.json
└── LICENSE
```

### 1. 安装插件

把包解压到任意位置，然后任选一种方式：

```bash
dsh plugin --profile <profile> add <path-to-unzipped-directory>
```

或者在你 profile 的 `package.json` 中把该目录添加为 `link:` 依赖，并在 `dsh.profile.bundles` 中注册它。

### 2. 一键安装（推荐）

重启 DSH，然后进入**Plugins → dsh-minecraft-agent → Config**，在设置区域打开**"一键安装 / 修复"**，然后保存。

它会自动完成以下操作（大约 4–5 分钟，取决于你的网络）：

| 步骤 | 做什么 |
|---|---|
| 1 | 检查 Java 21（如果缺失会告诉你需要安装什么） |
| 2 | 创建服务器目录 |
| 3 | 下载 `fabric-installer` → 安装 Fabric 服务器（包括约 49 MB 的原版服务器） |
| 4 | 写入 `ops.json`（bot 和主人设为 op 等级 4） |
| 5 | 在 `agent/` 内运行 `npm install` 安装 bot 依赖（约 840 MB） |

进度会实时写入只读的"安装进度"字段。完成后该开关会自动关闭。

> 为什么需要一键：缺少上述任何一步都会表现为"连不上"或"命令没反应"，而且很难排查。尤其是 `ops.json`——没有 op 时，`/tp` 和 `/time` 会被服务器**静默拒绝**，而 bot 仍然报告成功。

### 3. 外部依赖不包含在包内

这个包故意**只包含源代码**。以下内容由一键安装在目标机器上下载/安装，**不**包含在本发行版中：

- **Java 21+**（必须安装在机器上；安装程序会自动发现它）
- **Minecraft + Fabric 服务器**（安装到 `serverDir`）
- **mineflayer 及其依赖**（安装到 `agent/node_modules`，约 840 MB）

如果一键安装失败，你可以手动安装 bot 依赖：

```bash
cd <unzipped>/agent
npm install --omit=dev
```

并把 `serverDir` 指向你自己的 Fabric 服务器。

### 4. 关于 `agentDir`

插件会在**自身包目录内**查找 `agent/`（`join(packageDir, 'agent')`），所以从任意解压位置都能工作——你**不需要修改 `agentDir`**。

### 5. Minecraft 服务器

一键安装会把它安装到 `serverDir`。便携版默认路径是 `~/.dsh/minecraft-agent/fabric-server`（在 Windows 上位于你的用户目录下，例如 `C:\Users\<you>\.dsh\minecraft-agent\fabric-server`）。你也可以把 `serverDir` 指向一个已有的 Fabric 服务器。

## 配置

**推荐使用设置面板**（Plugins → dsh-minecraft-agent → Config）；每个字段都有说明，点击即可保存。你也可以直接编辑 profile 的 `cordis.patch.yml`：

```yaml
- id: dsh-minecraft-agent
  config:
    # ── 服务器 ──
    serverDir: ~/.dsh/minecraft-agent/fabric-server  # 服务器所在位置（一键安装会创建在这里）
    mcPort: 25565                                    # 服务器端口
    javaPath: ''                                     # 留空 = 自动发现 Java 21
    worldName: tide                                  # 世界名称（更改 = 新世界）
    difficulty: normal                               # peaceful / easy / normal / hard
    gamemode: survival                               # survival / creative / adventure / spectator
    levelSeed: ''                                    # 留空 = 随机
    onlineMode: false                                # 局域网/离线账号时关闭
    # ── bot ──
    botName: DeepSeek                                # bot 的游戏内名称
    ownerName: master                                # 只监听这个玩家；留空 = 所有人
    controlPort: 3008                                # 插件 ↔ bot 的 HTTP 端口
    host: 127.0.0.1
    agentDir: ''                                     # 留空 = 使用随包附带的 agent/
    # ── 开关 ──
    autoStart: true                                  # 保持 bot 进程存活
    autoStartServer: true                            # 服务器未运行时启动它
    autoSetup: false                                 # true = 一键安装（自动重置）
    gatewayEnabled: true                             # 把所有会话都加入 minecraft 工具
    presetEnabled: true                              # 创建"Minecraft world"预设
    presetName: Minecraft world
    basePreset: standard
    actionTimeoutMs: 180000                          # 每个动作的最大等待时间
    # ── 只读 ──
    setupStatus: ''                                  # 安装进度（由插件写入）
```

> `ownerName` 默认是 `master`（一个通用占位符）——**请把它替换成你的 Minecraft 用户名**，这样 bot 才知道要监听谁的聊天。旧的 `relayChat` / `relaySystem` / `targetSessionId` / `pollSeconds` 设置已被**移除**。

### 哪些改动需要重启

| 改动项 | 操作 |
|---|---|
| `serverDir` / `mcPort` / `worldName` / `difficulty` / `gamemode` / `levelSeed` / `onlineMode` | 重启**服务器**（插件会重写 `server.properties`） |
| `botName` / `ownerName` / `host` / `controlPort` / `agentDir` | 重启 **bot**（自动） |
| `gatewayEnabled` / `presetEnabled` / `presetName` / `basePreset` | 重启 **DSH** |
| `actionTimeoutMs` | 立即生效 |

## 入口工具

所有会话都会获得一个 `minecraft` 工具：

```
{"action":"launch"}                                  启动服务器 + bot，等待进入世界
{"action":"help"}                                    完整命令列表
{"action":"state"}                                   显示状态
{"action":"say","args":{"text":"hi"}}                在游戏里说点什么
{"action":"chop","args":{"count":3,"say":"on it"}}   砍 3 棵树并回复
{"action":"mine","args":{"name":"iron_ore","count":8}} 挖 8 个铁矿石（自动挖隧道）
{"action":"build","args":{"x1":295,"x2":305,"z1":295,"z2":305,"y":63,"height":4}}
                                                      搭建一个 11×11×4 的圆石框架
```

每个动作都支持 `say` 字段：一次调用里既回复又干活。

## 已知限制

- **`agent/` 的依赖未打包**：mineflayer 太大（约 840 MB）——请运行一键安装或手动执行 `npm install`。
- **Minecraft 服务器未打包**：`serverDir` 必须指向你自己的 Fabric 服务器（一键安装可以帮你安装）。
- **没有工具调用 = 没有消息**：聊天依附于工具结果；刻意没有独立的注入通道。
- 转发的 `cmd` 命令要求 bot 拥有 op（`ops.json`），否则服务器会静默拒绝，而 mineflayer 仍然返回"成功"。
- 通过 mineflayer 发送的中文参数在服务器控制台（GBK）里显示为乱码，但在游戏内显示正常。
- 截图使用 `prismarine-viewer` + 无头浏览器，比数据命令慢得多；尽可能优先使用 `pos` / `scan`。

## 许可

MIT——见 [LICENSE](LICENSE)。
