# World Tree（私有知识库）

<img src="docs/screenshots/settings.png" width="860" alt="设置 → 私有知识库">

`v1.1.0` · `DSH 0.3.x` · `MIT` · 仓库：[1122438/We-Plugin2](https://github.com/1122438/We-Plugin2)

给模型的**私有搜索引擎**：可写、可查、有目录。

- 真值是 `~/.dsh/knowledge/store/<kb>/` 下的普通 `.md` 文件，索引是可随时重建的 SQLite（FTS5）。
- 四个工具：`kb_search` / `kb_read` / `kb_write` / `kb_outline`（Host 层注册，所有预设的 agent 都能用）。
- 内置 agent 预设 **「知识库整理」**（id `kb-curator`）：「只加提示词、不新造工具」，把收到的资料整理成卡片。
- 设置 → **私有知识库**：看、改、筛选、屏蔽、批量删除。
- 输入框下方 → **知识库**：本对话的开关 / 下一次先搜 / 引用条目或整库。

## 数据

```text
~/.dsh/knowledge/
├── kbs.json                          # 库清单
├── sessions.json                     # 会话级状态：enabled / pending / citations
├── store/<kb>/**/*.md                # 真值（可以拿任何编辑器改）
├── index/<kb>.sqlite                 # 索引，可重建
└── history/<kb>/...                  # 每次改写前的旧版
```

front-matter：`title / kind / aliases / tags / summary / blocked / source / userNote / aiNote / updated`。

- `kind: entry`（默认）= 条目，`kind: source` = 原文。**放在 `原文/` 下、又没写 kind 的，也当 source**（kb_write 兜底）。
- `blocked: true` 的条目仍在设置页列表里，但 `kb_search` 永远搜不到；**引用**不受影响。
- 中文检索：自己切 **bigram**（`今天天气很好` → `今天 天天 天气 气很 很好`）+ FTS5 BM25。 标题 / 别名 / 标签 / 摘要 / 正文都查。

## 工具

| 工具 | 干什么 |
| --- | --- |
| `kb_search { query, kb?, limit? }` | 关键词 → 卡片（标题 / 章节 / 摘要 / 片段 / id） |
| `kb_read { id?, doc?, section?, kb?, max_chars?, offset? }` | 读一张卡、或某篇 / 某节；原文整篇连续返回；默认 4000 字，最大 60000，可分页 |
| `kb_write { kb?, path, title, content, summary?, aliases?, tags?, source?, kind?, userNote?, aiNote?, mode? }` | 新建或更新一个 .md（留旧版） |
| `kb_outline { kb?, doc?, offset?, limit? }` | 不带参数列所有库；带 kb 列该库全部条目；带 doc 列该篇章节 |

## 五种类目（写进 kb-curator 预设的提示词，只此一家）

写故事的、记普通知识的，共用同一套；**路径第一段和 tags 第一枚都用它们**，不要另造「角色」「生物」「章节」：

| 类目 | 收什么 |
| --- | --- |
| 人物 | 谁：人、神、兽、鸟都算 |
| 地点 | 哪里 |
| 物件 | 什么：武器、信物、道具 |
| 概念 | 规则、术语、组织、称谓、旧事、传说 |
| 事件 | 发生了什么：一章 1～3 张，写谁、在哪、做了什么、结果如何 |

一篇原文的数据流程：`kb_write(kind='source')` 原样存原文 → 拆出多条 `entry`（上面的类目）→ 每张 `source` 写出处。
**回答时不用列「来源：…」**（world-tree:index 与预设提示词都明确说了）——`source` 只是卡片自己的出处字段。

## 设置页

- 顶部：库下拉、类型页签（**默认「条目」**）、筛选框、只看已屏蔽。
- 分类：**类目**（路径第一段：人物 / 地点 / 物件 / 概念 / 事件）一排带数量的 chips；点一下只看该类，再点取消。
- 操作：新建条目 / 新建原文 / 新建库 / 重建索引 / 重命名库 / 删除库。
- 列表：平时只有「N 条 · 批量选择」；进入批量选择才出现全选 / 已选 N / 删除所选 / 退出（Esc 也能退）。
- 阅读视图（默认）：摘要 / 别名 / 标签、**介绍**（条目）或**原文**（原文）装在一个可滚动、可拖高的框里（默认最高 176px），底下是出处。
- 编辑：标题、摘要、别名、标签、介绍/原文；原文还有 用户备注 / AI 备注（两者都是 textarea）。
- 批量删除是彻底的（文件 + 旧版 + 索引），弹窗确认后不可恢复。

## 会话级功能（输入框下方「知识库」）

- 点「知识库」直接开关**本对话引用知识库**（默认关，开着时只有树形图标变强调色）。
- 「管理」打开弹层：
  - **本对话引用知识库** switch：开着时模型遇到设定 / 专有名词会先去 `kb_search`。
  - **下一次回答先搜一下知识库**：只对一轮生效，可点「撤回」取消。
  - **引用**：引用某个条目或整个库（不限字数；已屏蔽的也能引用）。引用的资料会随每轮回答一起给模型，直到移除。
- 状态存在 `sessions.json`（按 sessionId）；空状态不留记录。

## 自测

```bash
node test/unit.mjs     # core：front-matter / bigram / 切块 / 搜索 / 屏蔽 / 保存冲突
node test/v2.test.mjs  # 原文 kind / 备注 / 库改名删除 / source 读法
node test/v4.test.mjs  # 会话级状态读写
node test/v5.test.mjs  # kind 兜底 / LIKE 转义 / 批量删除 / 会话回收 / 引用拼块 / readMax
node test/v6.test.mjs  # kbScope：状态 / 提示词 / 工具层硬约束
node test/v7.test.mjs  # 标签进 FTS / 旧索引 schema 2→3 自动重建
```

## 版本小记

- **v2** 原文 `kind: source`、类型筛选、新建原文、阅读视图、库改名删除。
- **v3** `kb_outline`、`kb_read` 分页（上限 60000）、硬删除、批量删除。
- **v4** 输入框旁的「知识库」入口：本对话开关（默认关）、下一次回答先搜（可撤回）、引用条目 / 整库。
- **v5** 批量选择模式、弹层配色与设置页统一、会话状态进入页面就读。
- **v6** 去掉两条小提示；`原文/` 下 kind 兜底；提示词加「拆条目」与 `kb_outline`。
- **v7** 五类目 + 标签规则；介绍/原文的可滚动读框；「正文」改称「介绍」；默认筛选「条目」；元数据统一到「人物」。
- **v1.0.1** 会话级搜索范围 `kbScope`（提示词 + 工具层硬限制）；HTTP 路由 `auth: required`；`engines.dsh >=0.3.0-rc.1`。
- **v1.1.0** 索引写入事务化（重建 30.8s→0.38s）；类目筛选行；「移除」贴右；tags 进 FTS（schema 3）。
