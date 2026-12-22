# 上下文压缩

按会话调整 DeepSeek Harness 的上下文压缩行为。设置入口在 **设置 → 上下文压缩**。

## 解决什么问题

Harness 自带的自动压缩有两个硬约束：

- **阈值只认模型路由。** 触发阈值来自 `thresholdRatio`（默认 0.8），只能按 provider/model 用 `modelPolicies` 覆盖；没有任何会话级入口。
- **提示词是模块常量。** 摘要指令写死在 `compaction-basic` 的 `summarizer.ts` 里，配置白名单不允许出现未知 key，所以改不了。

这个插件在插件层补上这两个入口，安装目录一个字节都不动。

## 设置页能做什么

- **选会话。** 左侧列出当前 profile 的会话（标题、工作目录、相对时间），可用标题、路径或会话 id 搜索。正在运行的会话带状态点；分支会话带「分支 / 旁支 / 回溯」标签；已定制的会话带「已定制」或「自动压缩已关」标签。配置过但落在最近 300 条之外的会话也会追加在列表里，避免设置无法清除。
- **自动压缩开关。** 关掉后，该会话只在手动 `/compact` 时压缩，越过阈值也不会自动触发。
- **上下文清洗开关。** 打开后，发给模型的请求会剥离助手的 `reasoning` 块，并把超过 8192 字符的工具结果压成「头 4096 + 尾 1024 + 省略标记」。只改变模型看到的内容，会话记录一字不动；关掉即恢复原文。清洗不会碰用户消息、system 消息和工具调用结构。
- **触发阈值。** 分「跟随系统默认」和「自定义阈值」两态。跟随默认时不写入任何值，行上也不会显示成「已定制」；自定义时是 5%–95% 的滑杆，滑杆下面那条进度条是当前占用，竖线是生效阈值。
- **摘要提示词。** 替换内置指令，留空即使用系统默认；可以展开查看默认全文再改。字数上限 20000，输入框下面有实时计数。
- **立即压缩。** 对已打开的会话按**自动压缩策略**跑一次：先剪掉超大工具输出，保留最近约 16% 原文，只压缩更早的平衡区间。不调用 `compactNow`——那条路径 `retainTokens = 0`、跳过剪枝，强度过大。按钮旁写明替换不可还原。
- **清除设置。** 单个会话或全部，恢复系统默认；「清除全部」需要点两次确认。

未单独设置的会话完全不受影响。每一项都能单独清除：把阈值切回「跟随系统默认」、清空提示词、关掉开关，互不牵连。

## 实现方式

两个带会话标识的接缝：

| 要改的 | 接缝 | 认会话的字段 |
|---|---|---|
| 阈值 | `ctx.tokenMeter.measure(session, requestHeader)` | `session.id` |
| 提示词 | `llm/stream` 瀑布 | `options.sessionId` |

**阈值。** 自动路径 `compactPressure` 是唯一带 `requestHeader` 调用 `measure` 的地方，判定条件是 `measurement.totalTokens < thresholdTokens`。按 `0.8 / ratio` 缩放上报的总量，同一个比较就会在 `ratio × 窗口` 处触发：低于 80% 时总量被放大、压缩提前；高于 80% 时总量被缩小、压缩推后。压完重测走同一条缩放，收敛判断仍然成立。不带 header 的调用（手动压缩、溢出恢复、ACP 用量上报）原样返回，不受影响。关掉自动压缩时上报 0，任何阈值都到不了。

缩放只对 `min(W × 0.8, W − O − B)` 里第一项生效：当预留输出 `O` 加余量 `B` 先撞线时，真实触发点仍是 `W − O − B`，滑杆往低调不动这个上限。大窗口模型（例如 1M 上下文窗口）通常不会碰到这个边界。往高调（>80%）则会真的把压缩推到窗口更满的时候，代价是留给模型输出的余量更少。

**提示词。** 摘要调用是 `purpose: 'compaction'` 且带 `sessionId` 的 `llm.stream`，指令是重放前缀之后的最后一条 user 消息。只替换这一条，前缀（会话自己的 system prompt、tools、历史消息）逐字节保留，provider 的 KV cache 仍然命中。

回填时的前言和 `<compacted-summary>` 标签由 `region.ts` 硬编码，没有钩子，这个插件改不了。

**上下文清洗。** 另一个 `llm/stream` 监听器只处理 `purpose` 未设置的普通对话请求，辅助调用（摘要、标题生成等）一律跳过。它把 assistant 消息里的 `reasoning` 块去掉，并按 Unicode code point 把超长工具结果的文本块压成头尾两段，中间插入 `[... tool result middle cleaned for context ...]`。用户消息、system/developer 消息、工具调用与结果的配对关系都不动；原文仍在会话里，所以关掉开关就恢复。清洗不改变触发点：`totalTokens` 保持原文计量，压缩仍在原来的阈值位置发生。它改变的是「16% 的保留预算怎么花」——`estimateMessage` 对比原文与清洗后消息得到每个节点的折算价（夹在 0.1–1），只替换 `measurement.nodes[].tokens`；`selectCompactableRange` 按折后价从新往旧累加，于是同样 16% 的预算能覆盖更多条消息。折算结果按会话缓存到 surface 换代为止。代价是请求前缀被改变，provider 的 KV cache 命中率会下降——同一个会话里保持开关不变就能维持稳定前缀。

**服务位置。** 这个 profile 里 `compaction-basic`、`command-compact`、`tool-result-pruner` 可能挂在 agent preset 的 `cordis:group`（`isolate: compaction`）里，根 context 解析不到。所以「立即压缩」先试 `agent.ctx.get('compaction')` 和根查找，都失败时扫 `ctx.reflect.store` 里所有名为 `compaction` 的实现，并优先选 context 是 agent context 祖先的那一个——这样 isolated 引擎也能找到。阈值和提示词两个接缝不受影响：`llm` 和 `tokenMeter` 没有被 isolate，预设子 context 解析到的仍是同一个服务实例。

## 配置与数据

设置存在 `$DSH_HOME/compaction-tuning.json`，激活时读一次、每次修改原子写入，请求路径上不读盘。删掉这个文件等于全部恢复默认。

页面数据走插件自己的同源路由 `/api/compaction-tuning/{state,session,reset,compact}`。

## 已知限制

- **只对正在运行的进程生效。** 设置在会话下一次请求时生效；「立即压缩」要求该会话在当前进程里打开。
- **提示词原样发给模型。** 插件不做翻译、不改写，自定义内容会逐字作为摘要指令发出，所以写中文也完全可以；默认那条是英文原文。
- **摘要体积硬门槛。** 提示词要求太多细节时，摘要可能比被替换的区间更大，Harness 会直接放弃这次压缩（页面上会显示对应原因），这不是插件加的判断。
- **不改保留量。** 压缩后原样保留的最近尾巴仍是窗口的 16%（`retainRatio`），这个插件没有动它。
- **不改手动压缩的保留策略。** `/compact` 本来就不看阈值、不跑剪枝、只留最后一个节点。
- **只隐藏子代理会话。** 分支会话会列出并标注：播种式 fork（`parentSession` + `isSeeded`，无 `origin`）标「分支」，`origin: side` 标「旁支」，`origin: rewind` 标「回溯」。只有 `origin: subagent` 或 `delegationDepth > 0` 的子代理被排除。
