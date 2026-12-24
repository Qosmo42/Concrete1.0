# TomaPlan QA 使用说明

## 日常入口

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\qa\run-smoke.ps1
```

- 每次改动后先跑这一条。
- 自动把 `qa/fixtures/smoke-store.json` 复制到 `qa/test-data/data/store.json`，每个脚本独立起步。
- 不读写真实存档 `%APPDATA%\YanTuTomato`；`run-smoke.ps1` 会在跑前/跑后对真实存档做 SHA-256 + 大小比对，被改动直接失败。
- 目标：200 秒内跑完；失败返回非 0。

## 三档分类

| 档位 | 含义 | 入口 |
|---|---|---|
| smoke | 每次改动必跑的核心回归 | `manifest.json` 的 `smoke`，由 `run-smoke.ps1` 执行 |
| special | 按改动范围单独跑，不进入日常冒烟 | `manifest.json` 的 `special`，用 `run-eval.ps1` 单跑 |
| quarantine | 已知过期或依赖旧结构，不作为验收依据 | `manifest.json` 的 `quarantine` |
| audits | 只读审计脚本，输出静态统计，不替代交互回归 | `manifest.json` 的 `audits`，如 `r86-challenge-plant-audit.js` |
| unclassified | 尚未归类的历史脚本，默认不进入日常回归 | `inventory.csv` |

## 规则

1. 新增 QA 脚本必须登记到 `manifest.json`；没有登记的脚本不算验收依据。
2. 冒烟脚本必须自己造数据，或明确依赖 `fixtures/smoke-store.json`，不能依赖上一个脚本的残留状态。
3. 脚本只能写 `qa/test-data` 或 `qa/capture-data`，不能碰 `%APPDATA%\YanTuTomato`；主进程会按 `dataMode` 拒绝越界写入。
4. 修 bug 必须留下一个能复现它的回归脚本；脚本名称写清模块和边界。
5. 过期脚本先进 `quarantine`，确认无人引用后再移到 `qa/_archive`，不直接删除。
6. `qa/_archive` 只做追溯，不参与日常回归；要恢复先移回 `qa/` 再登记 `manifest.json`。

## 清单

- `manifest.json`：权威的 smoke / special / quarantine 列表。
- `data-guard-check.js`：数据目录隔离 + 主进程写入闸门 + 写前快照的 11 项专项断言。
- `inventory.csv`：全部 QA 脚本的自动分类；`archive-candidate` 已移到 `qa/_archive`。
- `fixtures/smoke-store.json`：冒烟基线存档，2 个任务 / 3 个倒数日，不含真实用户数据。
- `_archive/`：131 个历史脚本，保留可追溯，不参与回归。

当前 `qa` 根目录保留全部现行脚本，`_archive` 131 个文件。最近一次完整冒烟 14/14 测试全过，约 169.2 秒；用户本机有真实专注在计时时，外部存档 SHA-256 闸门会因应用每 15 秒自动补存而 exit 2，此时需先确认变化仅来自计时字段，不能当作 QA 写入了真实存档。

2026-12-15 专项（2.5.43 正计时口径 + 热力图线性化）：新增 `r140-countup-labels-check.js` **19/19** —— 正计时时间轴块徽标写「正计时」且不带 `is-partial`、`::after` 角标为「正计时」、「暂停 7 分钟」仍保留、番茄中途块仍标「未完成」、完成块不出徽标、tooltip 含「正计时（不限时长…）」、今天记录四分支标记、统计页 `kpiRate=50`/`kpiCount=1`、总时长仍含正计时。`stats-r59-heat-check.js` 按线性口径重写 **7/7**（0/1/60/96/192/240/288/384/480/720 分钟：0 分钟中性底、1 分钟最浅绿、240 分钟正好落在色阶中点 `rgb(108,183,124)`、8 小时 ≈ `rgb(32,86,53)`）。两个旧脚本修掉过期交互：`r69-timeline-focus-check` 与 `calendar-timeline-check` 仍按「单击编辑」写，时间轴早已是双击，改为派发 `dblclick` 后分别 **24/24**、**21/21**。`stats-dist-range-check`（依赖 2.5.24 重构前的卡片级范围按钮，`.dist-card .seg` 已不存在）、`weekly-range-check`（依赖独立周报页，现挂在统计页底部且 `registry.activate('weekly')` 不再生效）移入 `quarantine`；`r140` 登记进 `special`。全量冒烟 **14/14，189.5 秒**，真实存档未改动。视觉 `r140-timeline-blocks.png`、`r140-timeline-dark.png`、`r140-todaylog.png`、`r140-stats.png`。

2026-12-11 专项（2.5.34 待办紫点 + 时间轴交互审计）：`r95-calendar-note-ux-check.js` 扩到 **37/37**，新增「键盘 Enter 打开便签编辑」「Esc 关闭」「双击待办勾选圈不弹编辑器」「编辑器标题里的空格不被抢键」等；`r94-calendar-todo-check` 26/26、`r92-semantics-check` 17/17、全量冒烟 14/14（170.3 秒）。视觉 `r97-calendar-purple-light.png`、`r97-calendar-purple-dark.png`（月历格子与左侧导航的紫色待办点）。

2026-12-11 专项（2.5.33 双击编辑 + 待办调色 + 字号 + 现在线）：`r95-calendar-note-ux-check.js` 扩到 **33/33**，新增「单击便签不弹编辑器」「双击已有待办打开『修改这条待办』」「选玫瑰色保存后存档 `color='rose'` 且卡片带 `tone-rose`」「切换页面重绘 3 次后 `.tl-now` 仍只有 1 条（附带 `now-line-single`）」。`r94-calendar-todo-check` 26/26、`r92-semantics-check` 17/17、全量冒烟 14/14。视觉 `r96-timeline-color-light.png`、`r96-timeline-color-dark.png`、`r96-todo-editor-light.png`（六色待办 + 编辑浮层颜色行）。

2026-12-11 专项（2.5.32 待办小点 + 左侧便签拖边 + 编辑器浮层）：新增 `r95-calendar-note-ux-check.js` **27/27** —— 2 条未完成待办的日子格子里 `.cal-todo-dot` 带 `is-count` 与数字 2、tooltip「待办：2 条未完成」、`.cal-flags` 收拢、导航日历 `.nav-dot.is-cal` 自动亮起、`navBadgeState().calendar=true`；便签卡有上下 `.tl-note-grip`；双击左侧 16:00 空白开出「16:00–17:00」新建便签、`getComputedStyle(position)==='absolute'`、卡片高度与滚动区高度不变（不推时间轴）、浮层不越出卡片；标题与备注落盘、拖上把手把开始时间前移 30 分钟且结束不变、最短 15 分钟；右侧待办编辑器同样绝对定位、Esc 可关；待办全部完成后格子点与导航点一起消失、`navBadgeState().calendar=false`。视觉 `r95-calendar-dots-light.png`、`r95-note-editor-light.png`、`r95-note-editor-dark.png`。全量冒烟 **14/14，166.2 秒**；`r94-calendar-todo-check` 26/26、`r92-semantics-check` 17/17；发布门禁 `-141` `ok:true`。
2026-12-11 专项（2.5.31 日历待办列 + 小森林收获可再种）：新增 `r94-calendar-todo-check.js` **26/26** —— 三栏几何（`.tl-main` / `.tl-todo` 各占 2/3、1/3，两块宽度和等于舞台宽）、便签留在左列且待办只在右列、标题/时间/备注/完成态渲染、勾选不弹编辑窗、双击空白按落点新建（13:00–14:00）、标题与备注落盘、拖上把手把开始时间提前 30 分钟且结束不变、最短 15 分钟、`normalizeTimelineTodos` 丢弃非法项并保留 `done`、每天 24 条上限淘汰最旧。新增 `r94-garden-replant-check.js` **12/12** —— 长成即清空地块、`daily` 当天立刻换成未收获的新种子、无 `restUntil`、关掉收获卡就出现「种下它」、当天真种第二株且 `minutes=0`、老存档 `harvested:true` 启动即重抽、`daily.date` 过期后跨天换种子。`r92-semantics-check.js` 的 `seed-core-rest-day-kept` 改为 `seed-core-no-rest-day`（**17/17**）。`forest-p1-check.js` / `forest-boot-harvest-check.js` / `p1p2-forest-midnight-check.js` 三个旧口径脚本同步改成「收获后土地空闲即可种」。`r73-calendar-timeline-zoom-check.js` 改三栏后仍 **21/21**。视觉 `r94-todo-lane-light.png`、`r94-todo-lane-dark.png`、`r94-garden-replant-light.png`。全量冒烟 **14/14，169.2 秒**；发布门禁 `-140` `ok:true`。

2026-12-10 专项（2.5.29 任务进度文案）：`r89-ui-check.js` 扩到 **18/18**，新增 ``ui-task-progress-target``（`.meta-progress` 匹配 `目标 0/5 个番茄`）与 ``ui-task-progress-no-week``（不含「本周」），fixture 任务补 `estPomodoros: 5`。视觉 `r92-task-progress-shot.png`。全量冒烟 **14/14，178.4 秒**。

2026-12-10 专项（2.5.30 单轮模式第二轮漏洞）：`r89-single-round-check.js` **22/22** —— 单轮休息里 `skipBreak()` 直接回空闲、等待后不自动开下一轮（E2/E3）；循环 2 的任务跳过休息仍接下一轮（G1/G2）；休息中途重启保留 `stopAfterBreak`、休息结束停（H1/H2）。视觉 `r93-single-break-shot.png`（「这一轮结束就停 · 起身走两步」+「结束本轮」）。全量冒烟 **14/14，181.9 秒**。

2026-12-10 专项（2.5.27 循环次数 1 = 只跑一轮）：`r89-single-round-check.js` **17/17**（任务级 1：专注 1 分钟完成后进 `break` 而不是 `long`、`stopAfterBreak=true`、休息结束回到 `idle/focus` 且不会自动接下一轮；全局 1 同样；任务级 2 休息完仍自动开下一轮；`round=2` + 每 2 轮仍走长休息；休息中 `skipBreak` 清掉标记；存档里 `settings.timer.roundsPerLong=1` 与任务 `roundsPerLong=1` 归一化后仍是 1）。`r89-ui-check.js` **16/16**（节奏摘要「不循环（一枪即停）」、节奏设置输入框 `min=1` 且值为 1、字段名「循环次数」、说明「1 = 只跑一轮」、任务行 meta「只跑一轮」、任务编辑弹窗 `min=1`、标签「循环次数（留空跟随全局）」、占位「跟随全局 N（1 = 只跑一轮）」、底部提示，以及 2.5.28 补的四条几何断言：两列都在、两输入框 top 差 ≤1、高度差 ≤1、两标签等高且 ≤24px）。两脚本均已进 `manifest.json` 的 `special`。视觉 `r89-rhythm-single-shot.png`、`r89-task-rounds-shot.png`。全量冒烟 **14/14，203.1 秒**（第一遍 `r90` 的 `scene-switch-one-on` 偶发 1 项失败，单独复跑 74/74）。

2026-12-09 专项（2.5.26 便签保存 + 补记手写任务名）：`r88-note-save-log-task-check.js` **25/25**（便签新建写入 `timelineNotes` 且 DOM 出现、保存后滚入视野并带 `is-fresh`、24 条上限淘汰 `updatedAt` 最旧而不是按开始时间砍、`commit` 返回 false 时保持编辑窗且提示「没保存成功」、编辑预填与更新、结束早于开始拦截、`normalizeTimelineNotes` 保最近 24 条；补记任务字段是 `input` 而非 `select`、自定义名落库 `taskId=null/tag='未指定'`、同名未完成任务继承 id 与标签、同名已完成任务不绑定、空名记未指定、编辑预填与改名、`commit` 失败保持编辑窗、今日记录显示自定义名）。`r68-memo-dedupe-check.js` 的 select 去重段同步改为输入框断言 **19/19**；`p1-manual-check.js` 改为手写同名任务，`ok:true`。

2026-12-08 专项（2.5.25 生长分钟双计）：新增 `r87-grow-live-double-check.js` **11/11**。
前半段用 mock timer 复刻 `timer.js` 的 `liveFocusMinutesSince(at)`（含暂停扣减），断言落账锚点必须是 `max(plantedAt, lastAt)`：刚落账 149 分钟时在途为 0、卡片 149；切任务拆段后只补拆段之后的 7 分钟；从没落账时在途等于本轮 12 分钟；中途种下只算种下后的 20 分钟；暂停 5 分钟不计；老存档 `lastAt=0` 退回按 `plantedAt` 算。后半段是真实渲染：种下猫咪树后跑一个 1 分钟番茄，落账后立刻读 `.hero-facts`，要求「已累计 1 / 480」而不是 2，并再等 8 秒确认不依赖 60 秒刷新也已稳定。修复前基线同一脚本 **8/11**：`unit-settled-no-double` 得到 bonus 149 / 卡片 298，`ui-hero-not-doubled-immediately` 与 `ui-hero-stable-after-8s` 都读到「已累计 2 / 480 分钟」（存档里是 1）——这正是用户截图的 149 → 298。已进 `manifest.json` 的 `special`。

2026-12-07 专项（2.5.24 段位掉 5 段 + VIII 加赠 + 小屏修复）：`r72-challenge-rules-check.js` **31/31**（取消 `protection`；上季 VIII 410h → 本季 III / 掉 5 段，V → 0、II → 0、新玩家 0 → 0；405h 加赠 0 份、414h 1 份、495h 10 份；10000 份归一化保留；继承段位不产生加赠；UI hero「上季 VIII 掉 5 段，最低 0」、无「保底保护」、VIII 加赠栏与按钮）。新增 `r77-rank-bonus-gift-check.js` **8/8**（414h 领取后 `rankBonus['2026-D']=1`、图鉴 +1、pending 不变、关闭礼物后中心显示待领 0）、`r77b-rank-bonus-empty-check.js` **8/8**（固定抽空盒仍记账、图鉴不变）、`r78-small-hero-check.js` **6/6**（980×660 hero 底边不超出场景、页面可滚动、花园植物在场景内）、`r79-rank-bonus-dark-check.js` **5/5**（深色 `.rank-bonus` 渐变、标题色 `rgb(241, 215, 158)`、按钮可见）。复跑 `r69` **22/22**、`r67` **7/7**、`challenge-center-check` `ok:true`。`r78-hero-metrics.js` 是尺寸测量诊断脚本，不进验收。`manifest.json` 的 `special` 已收 `r77` / `r77b` / `r78-small-hero-check` / `r79`，并新增 `audits: ["r86-challenge-plant-audit.js"]`；`r86` 用 `node .\qa\r86-challenge-plant-audit.js .\app` 运行，结果为 58 项奖励植物 / 58 个唯一植物 / 非特殊 0。视觉 `r72-challenge-rank-inherit-2524.png`、`r79-rank-bonus-dark.png`、`r78-small-before-980.png`、`r78-small-after-980.png`、`r78-large-after-1387.png`、`r78-small-garden-980.png`。

2026-12-07 专项（2.5.23 挑战规则 + 段位继承）：`r72-challenge-rules-check.js` **17/17**（朝朝暮暮六档阈值 31/62/93/124/155/186 与奖励序列 5 礼 / 糖果树 / 8 礼 / 布谷鸟钟 / 12 礼 / Lumine；赛季 C VI 为圣代树 + 5 礼、B VI 仍为 12 礼 + 5 礼；夜猫子 18:00 起算，18:30 计入、16:30 不计入；上季 VIII 410h → 本季 V / 掉 3 段 / 继承档位可领；上季 II → I；无历史 → 0；UI hero 与继承行文案）；复跑 `r69-challenge-catalog-check.js` **22/22**、`r67-challenge-order-check.js` **7/7**、`challenge-center-check.js` `ok:true`（14 类 / 13 卡 / 9 段位行）；`r86-challenge-plant-audit.js` 58 项奖励植物全部为特殊类。视觉 `r72-streak-six.png`、`r72-streak-six-bottom.png`（旧 `r72-challenge-rank-inherit.png` 已由 2.5.24 新规则截图覆盖）。三个挑战脚本已进 special。

2026-12-07 专项（2.5.22 时间轴便签 + 花园动画）：`r68-memo-dedupe-check.js` **20/20**（长便签的 `.tl-block-memo` 必须出现在时间轴块内并包含备注；15 分钟短便签必须带 `is-short`、备注可见、块内内容不被裁切）；`garden-sway-continuity.js` **12/12**（两株植物摇摆动画时间线连续、400ms 采样位置变化）；`garden-sway-motion-check.js` 验证去掉 `will-change` 后 `currentTime` 仍从 1099.9ms 推进到 1999.9ms；`garden-motion-check.js` **18/18**（新增断言「暂停后数据刷新仍保持暂停、节点不重建」——此前 `gardenScene.className` 重写会清掉 `is-motion-off`，该断言能复现）。96 株帧率探针 `119.8 fps / maxGap 16.7ms`，160 株 `119.6 fps / 16.7ms`；四个脚本均已进 special。

2026-12-07 专项（2.5.20 图鉴简介）：`r132-plant-desc-check.js` **14/14**（186 株简介非空、无重复、最长 30 字；四叶草不再写“三叶草是幸运”；五月至十二月蛋糕树必须以「累计专注满 N 个月」开头；天竺葵、芙蓉、落羽杉、愈创木、太空树、地球日树、黑森林蛋糕、提拉米苏、樱桃芝士蛋糕、椰子树等 26 组旧物种残留词不得出现）。已并入 smoke，作为第 13 项；复跑 `r87-catalog-detail-check.js` **23/23**；本轮全量冒烟 **14/14**，真实存档未改动。

2026-12-07 专项（2.5.19 白板删除即时执行）：`r131-whiteboard-delete-check.js` **17/17**（删线无确认框且连线立即消失、Ctrl+Z 恢复、卡片工具条删除无确认且关联线同删、Ctrl+Z 恢复卡片与连线、Delete 键同样即时、整张白板删除仍保留确认）；复跑 `r125-whiteboard-obsidian-check.js` **37/37**、`r126-whiteboard-group-check.js` **27/27**、`r127-whiteboard-layer-memory-check.js` **20/20**；`r30-calendar-ddl-check.js` **28/28**（国庆节渲染改为 `waitFor` 轮询）。全量冒烟 13/13 测试全过，外部存档指纹守护 exit 2 为本机 `-127` 正式版运行中自动补存，已按第 40 行既有口径确认不是 QA 越界写入。

2026-12-07 专项（统计页合并阶段回顾 + 便签表情）：`r129-review-merge-check.js` **20/20**（旧双 tab 与 `reviewPane` 已移除、回顾作为同一报表挂在底部、无独立范围选择器、回顾与上方统计卡片同宽、一句话小结与记录明细并排、月/季/日范围联动、每日一句按范围过滤且范围外不出现、每日一句与记录明细卡片内滚动、单日日期只写一次、`weeklyDebug.report` 与当前日范围一致、分享图无每日一句且保留概览/趋势/任务/分类/小结）；`_r19-stats-merge-check.js` 同步改为新结构，**14/14**。新增 `r130-notes-emoji-check.js` **16/16**（工具栏表情入口、200 个表情二级面板、面板内滚动、视口内定位、插入正文与字数提示、Esc 关闭不写入、编辑便签弹窗同样可用）。截图 `r130-review-month-light.png`、`r130-review-month-dark.png`（并排与同宽）、`r130-notes-emoji-light.png`、`r130-notes-emoji-dark.png`。两个专项脚本均已进 special。

2026-12-07 专项（统计页重构 + 半年热力图）：`r128-stats-layout-check.js` **25/25**（热力图置顶、单一 `日/周/月/季/年` 范围、KPI/趋势/占比/时段/任务联动、半年热力图、上半年/下半年切换与天数、月份标签只含本半年、年份回看往年且不改全页 week 范围、半年选择写入存档、年视图 5 年对比、热力图下钻、翻页与回到今天、**趋势图所有柱子底部齐平**）、`r128-stats-empty-check.js` 8/8（空数据各模块空态、时段仍四段、年视图可开）、`r128-delta-edge-check.js` 3/3（上期有记录但全中止时不误报“上期无记录”）、`stats-r59-heat-check.js` 5/5。`r128-stats-layout-check` 已进 smoke；另两个进 special。截图 `r128-stats-light-h1.png`、`r128-stats-light-h2.png`、`r128-stats-dark-h1.png`、`r128-stats-year-compare.png`、`r128-trend-light-nov.png`（30 天柱底齐平）、`r128-trend-dark-month.png`。

2026-12-06 专项：`r125-tools-check.js` 30/30（Lab P1 移除、多等待闹钟、计数器迁移）、`r125-whiteboard-obsidian-check.js` 37/37（上栏、四端口连线、边颜色、KaTeX、框选、右键平移、标签中点）、`pages-check.js` 13 页。`r125-visual-shot.js` 生成三联视觉图 `r125-tools-whiteboard.png`。旧 `whiteboard-check.js` 因仍断言 `.wb-node-actions` 等旧结构，已放入 `quarantine`。

2026-12-06 专项（2.5.18）：`r127-whiteboard-layer-memory-check.js` 20/20（三层 DOM 顺序、分组半透明、16px 实心箭头、拖动不重建 marker、单个 defs、切页卸载、DOM 与 JS 堆不增长）、`r126-whiteboard-group-check.js` 27/27、`r126-theme-layout-check.js` 23/23（新增计数器与双骰子同高断言）、`r125-whiteboard-obsidian-check.js` 37/37、`r125-tools-check.js` 30/30。`r126-visual-shot.js` 重新生成 2×2 视觉图 `r127-visual.png`。

2026-12-06 专项（2.5.17）：`r126-whiteboard-group-check.js` 27/27（双击空白新建流程卡、Shift 多选分组、组框与成员整体拖动、四边端口显式连线、边宽与箭头、顶部色条移除、切页保留）、`r126-theme-layout-check.js` 22/22（等待闹钟与计数器深色、计数器位于双骰子右侧、日历 350% 缩放与半点刻度）、`r73-calendar-timeline-zoom-check.js` 21/21、`r125-tools-check.js` 30/30（`counter-card-first` 已按新布局改为 `counter-after-double`）。`r126-visual-shot.js` 生成 2×2 视觉图 `r126-visual.png`。

2026-12-06 清理：`qa` 从 909.6 MB 降到 101.8 MB；保留 13 张仍被当前文档引用的基线截图（`r19-stats-review`、`r18-stats-view`、`r18-full-garden`、`满园花草效果`、`r20-stats-heat`、`r20-stats-heat-dark`、`r20-guide-1`、`r20-guide-6`、`r21-stats-heat`、`r21-stats-heat-dark`、`r21-nav-badges`、`r21-stats-realdata`、`r21-stats-realdata-lower`），删除其余历史截图、`qa/polish` 截图和全部 `.log`。脚本、`_archive`、`fixtures`、素材备份与测试数据目录未动。

