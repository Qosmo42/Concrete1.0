# Changelog

## 1.1.0 — 2026-12-23

### 性能

- SQLite 索引写入改为单事务：`reindexKb` / `indexDoc` / `deleteDoc` 不再逐条自动提交。
  400 篇 × 6 节（4800 张卡片）基准：重建 30.8s → 0.38s；写 400 篇 34.7s → 3.8s；改 100 篇 8.0s → 0.77s。
- 同一连接复用 prepared statement；别名 / 标签 / 摘要的 bigram 每篇只算一次；`stats` 的 3 次 COUNT 合成 1 条查询。

### 检索 / 数据

- tags 进入 FTS5（与别名同列，权重 2.5）；`SCHEMA_VERSION` 2 → 3，旧索引打开自动重建。
- 会话级搜索范围 `kbScope` 的提示词与工具层硬限制继续保留（本版设置页没有搜索范围面板）。

### 界面（以 v1.0.0 的版式为基础）

- 操作按钮下新增「类目」筛选行：全部 / 人物 / 地点 / 物件 / 概念 / 事件（带数量）；点一下只看该类；统计挪到这一行右侧。
- 引用条目的「移除」按钮贴右。
- 注意：v1.0.1 的「搜索范围」选择面板没有包含在这一版界面里；界面沿用 v1.0.0 的简洁版式。

## 1.0.1 — 2026-12-22

- 所有 `/world-tree/*` HTTP 路由显式 `auth: 'required'`（走 DSH `webserver/authorize` 路由准入）；`engines.dsh` 收紧到 `>=0.3.0-rc.1`。
- 新增会话级「搜索范围」`kbScope`：弹层里可多选库（不选＝所有库）。`world-tree:index` 提示词只列范围内的库；`kb_search` / `kb_read` / `kb_outline` 在工具层按 `exec.agent.id` 读会话状态，硬限制在范围内。
- `sessions.json` 的会话状态新增 `kbScope`；判断「空状态」时也看它（设了范围就不删记录）。
- 测试：新增 v6（kbScope）与 v4 状态期望值同步。

## 1.0.0 — 2026-12-20

首个公开发布。测试：5 个测试文件（含客户端冒烟）全绿。

### 它是什么

- 给模型的私有知识库：`kb_search` / `kb_read` / `kb_write` / `kb_outline` 四个 Host 工具。
- 真值是 `~/.dsh/knowledge/store/<库>/` 下的 `.md` 文件；SQLite FTS5 + 中文 bigram + BM25 索引可重建。
- 两种卡片：`kind: entry`（条目）/ `kind: source`（原文）。
- 内置「知识库整理」预设（id `kb-curator`）：只加提示词，把收到的材料整理成条目；收到原文时先原样存 `原文/`，再拆成五类目（人物 / 地点 / 物件 / 概念 / 事件）的条目，每张 `source` 写出处。

### 界面

- 设置 → 私有知识库：库下拉、类型页签（默认「条目」）、筛选、只看已屏蔽。
- 阅读视图：摘要 / 别名 / 标签 → 「介绍」（条目）或「原文」装在可滚动、可拖高的框里 → 出处。
- 原文编辑有用户备注、AI 备注（多行 textarea）。
- 批量选择模式：平时只有「N 条 · 批量选择」，进入后才有全选 / 已选 N / 删除所选 / 退出（Esc 也退）。
- 输入框下方「知识库」：点一下直接开关本对话知识库（默认关，开着时只有树形图标变色）；「管理」打开引用弹层。
- 弹层里：本对话开关（switch）、下一次回答先搜（一次，可撤回）、引用条目 / 整库（不限字数，已屏蔽的也能引）。

### 数据与行为

- front-matter：`title / kind / aliases / tags / summary / blocked / source / userNote / aiNote / updated`。
- 每次改写留旧版在 `history/<库>/…`；删除是硬删除（文件 + 旧版 + 索引），有确认弹窗。
- `blocked: true` 的条目设置页仍可见、可引用，但 `kb_search` 永远搜不到。
- `原文/` 下省略 `kind` 时自动当 `source`（`kb_write` 兜底）。
- 会话级状态存 `sessions.json`（enabled / pending / citations），空状态自动清掉。
- 回答里不再要求列「来源：…」；`source` 只是卡片自己的出处字段。

### 本次收尾（v1.0.0 之前的审计）

- `kb_read` 的 `max_chars` 上限对齐为 60000。
- `getCardsByDoc` 的 `LIKE` 查询转义 `%` / `_`。
- 重命名库成功后不再被踢回第一个库。
- 打开别的条目 / 换库时清掉旧的「已保存」提示；切会话时清掉上一个会话的开关状态。
- 批量删除改成一个事务、一次连接（75 条约 640ms → 28ms）。
- `openDb` 在版本一致时不再重跑建表语句；空会话状态从 `sessions.json` 清掉。
- 清掉死 CSS / 死词典项 / 旧备份；README 与 `docs/DETAIL.md` 更新。
- 新增 `test/v5.test.mjs`、`test/client.test.mjs`、`test/run-all.mjs`（`npm test`）。
