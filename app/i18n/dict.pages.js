// 第三批词条：对着覆盖率报告逐页补的「静态长文案与次级界面」。
// 与 dict.modules.js 分开维护，原因只有一个：这个文件里几乎全是整段说明文字，
// 改文案时一改就是一整段，放在一起更好对照。
export const PAGE_DICT = {
  // ---------- 专注页补充 ----------
  '正计时中': 'Counting up',
  '专注中': 'Focusing',
  '休息中': 'On a break',
  '长休息中': 'On a long break',
  '今日已专注': 'Focused today',
  '结束并记录': 'End & log',
  '结束': 'End',
  '中止计时': 'Stop the timer',
  '本次专注会记到这个任务上': 'This session will be logged to this task',
  '本次会记到这个任务上': 'This session logs to this task',
  '已累计': 'total',
  '给这次等待命名，如：水浴 20 分钟': 'Name this wait, e.g. water bath 20 min',
  '等待闹钟': 'Wait alarm',
  '每日目标': 'Daily goal',
  '循环次数 2–10 = 每几轮一次长休息；填 1 表示只跑一轮、休息完就停。':
    'Cycles 2–10: how many rounds before a long break. Set 1 to run one round and stop after the break.',
  '结束后自动开始休息': 'Start the break automatically',
  '专注完成不用手动点': 'No need to start the break by hand',
  '休息完自动开始下一轮': 'Start the next round after the break',
  '连续作战用，记得喝水': 'For long stretches — remember to drink water',
  '完成提示音': 'Completion sound',
  '系统合成音，不依赖音频文件': 'Synthesized in-app, no audio file needed',
  '系统通知': 'System notification',
  '最小化到托盘也能收到提醒': 'Works even when minimized to the tray',
  '正在计时的那一轮保持原时长': 'The round in progress keeps its current length',
  '专注小提示': 'Focus tips',
  '需要读材料时用': 'For reading material',
  '：读完 10 分钟内写下三句话总结。': ': write a three-sentence summary within 10 minutes.',
  '写东西时用': 'For writing',
  '：先写一版粗糙初稿，比等灵感靠谱。': ': get a rough first draft down — it beats waiting for inspiration.',
  '一次专注只留一个任务，切换成本比你想的高。':
    'Keep one task per session; switching costs more than you think.',
  '实验工具': 'Lab tools',
  '等待闹钟 · 可同时运行多个 · 不影响专注和植物':
    'Wait timer · run several at once · no effect on focus or plants',
  '等待结束，闹钟正在响': 'Wait is over — the alarm is ringing',
  '点这里关闭闹铃；点卡片空白处也可以': 'Click here to stop the alarm (clicking the card works too)',
  '名称': 'Name',
  '开始等待': 'Start waiting',
  '再等一次': 'Wait again',
  '可以同时开多个等待；切到别的页面或最小化也继续计时。等待不计入专注分钟，也不会让植物生长。':
    'You can run several waits at once; they keep counting when you switch pages or minimize. Waiting adds no focus minutes and does not grow plants.',

  // ---------- 任务页补充 ----------
  '清理 7 天前已完成': 'Clear items done over 7 days ago',
  '批量撤销完成': 'Undo completion in bulk',
  '在上面输入框写一件要做的小事，回车即可添加；想提前安排就点「为明天安排」或选日期':
    'Type a small task in the box above and press Enter; to plan ahead, use "Schedule for tomorrow" or pick a date',
  '，写报告这类大活拆成「找资料」「出初稿」「改图表」几步。':
    '. Break big jobs like a report into "gather sources", "first draft", "fix the charts".',
  '留一个': 'Keep one',
  '一个任务': 'Keep each task',
  '控制在 1–2 个番茄': 'to 1–2 pomodoros',
  '拆小一点更好开工': 'Smaller steps are easier to start',
  '要做什么？例如：整理方案里的图表': 'What needs doing? e.g. tidy up the charts in the proposal',
  '番茄数': 'Pomos',
  '进行中没有任务': 'Nothing in progress',
  '今天的任务都完成了': 'All of today’s tasks are done',
  '还没有任务': 'No tasks yet',
  '重复任务': 'Repeating tasks',
  '新建重复任务': 'New repeating task',
  '还没有重复任务。每天固定要做的事（阅读、背单词）放这里，打开应用就自动进清单。':
    'No repeating tasks yet. Put the things you do every day (reading, vocabulary) here and they enter the list on launch.',
  '这是重复任务今天的实例，修改只影响今天，后续仍按模板生成。':
    'This is today’s instance of a repeating task; edits only affect today, later days still follow the template.',
  '改标题、番茄数量和节奏；只改这一条任务。':
    'Change the title, pomodoro count and rhythm; only this task changes.',
  '预计番茄数（0 = 不设）': 'Expected pomodoros (0 = none)',
  '预计番茄数填 0–99 的整数': 'Expected pomodoros must be an integer from 0 to 99',
  '没有 7 天前完成的重复任务': 'No repeating tasks finished over 7 days ago',
  '清理已完成的重复任务': 'Clear finished repeating tasks',
  '编辑重复任务': 'Edit repeating task',
  '删除重复任务': 'Delete repeating task',
  '长期任务': 'Long-term',
  '（主线项目）常驻列表，每次开工都能挑到。':
    '(main project) stays pinned so you can always pick it up.',
  '完成就打勾，阶段回顾会自动把这一段时间的完成项写进去。':
    'Tick things off and the review will pick up what you finished in this stretch.',

  // ---------- 统计页补充 ----------
  '全部标签': 'All tags',
  '有记录天数': 'Days tracked',
  '本周还没有专注记录，完成第一个番茄后这里会给出阶段结论。':
    'No focus records this week yet — finish your first pomodoro and a conclusion will appear here.',
  '专注趋势': 'Focus trend',
  '按天': 'By day',
  '按标签': 'By tag',
  '按任务': 'By task',
  '做一次专注，这里会按任务标签分块': 'Focus once and this splits into task tags',
  '时段分布': 'Time of day',
  '上午': 'Morning',
  '6–12 点': '6–12',
  '下午': 'Afternoon',
  '12–18 点': '12–18',
  '晚上': 'Evening',
  '18–24 点': '18–24',
  '深夜': 'Late night',
  '0–6 点': '0–6',
  '本周还没有专注记录，开一个番茄就能看到时段分布':
    'No focus records this week yet — start a pomodoro to see your time of day.',
  '任务时间分布': 'Time per task',
  '完成第一个番茄后，这里会显示时间花在了哪些任务上':
    'Finish your first pomodoro and this shows which tasks took the time.',
  '历年对比': 'Year over year',
  '近 5 年 · 点年份切换': 'Last 5 years · click a year to switch',
  '这一阶段': 'This stretch',
  '分享图': 'Share image',
  '到': 'to',
  '最多 366 天，图表会自动按段汇总': 'Up to 366 days; the chart groups by period automatically',
  '每日专注': 'Daily focus',
  '主要投入': 'Main investment',
  '本期种植': 'Planted this stretch',
  '这一阶段还没收获植物，专注养大一株就会出现在这里':
    'No plants grown in this stretch yet — raise one with focus and it shows up here.',
  '这一阶段还没写每日一句，去日历页点日期就能补':
    'No daily line for this stretch yet — open the calendar and click a date to add one.',
  '一句话小结': 'One-line summary',
  '这一阶段还没有专注记录。先从一小段开始，阶段回顾会慢慢长出内容。':
    'No focus records in this stretch. Start with a short session — the review fills in as you go.',
  '复制这段文字': 'Copy this text',
  '存成图片': 'Save as image',
  '记录明细': 'Record details',
  '这一阶段还没有记录，开始第一个番茄吧':
    'Nothing recorded in this stretch yet — start your first pomodoro.',

  // ---------- 日历页补充 ----------
  '这个月还没有记录': 'Nothing recorded this month',
  '这天没有专注记录': 'No focus records on this day',
  '心情 / 状态': 'Mood / state',
  '上下滚动选择': 'scroll to pick',
  '点「添加便签」记下这段时间做了什么；点「新建待办」，或直接在右侧一列双击空白；番茄专注会自动出现在时间轴里。':
    'Use "Add note" to log what you did; use "New to-do", or double-click empty space in the right column. Pomodoro sessions appear on the timeline automatically.',
  '双击这一列的空白处，写一件要做的事': 'Double-click empty space in this column to add a to-do',
  '新建后可以拖上下边缘改时间，也能写备注 / 心得':
    'After creating it, drag its top or bottom edge to change the time; notes work too',
  '番茄专注': 'Pomodoro sessions',
  '暂停 / 离开': 'Pauses / away',
  '我的便签': 'My notes',
  '待办（右侧列）': 'To-dos (right column)',
  '双击便签写备注；双击专注块写心得；双击待办改内容 / 时间 / 颜色；点待办左侧圆圈标记完成；右侧待办列双击空白即可新建':
    'Double-click a note to add a remark, a session block to add a reflection, a to-do to change its text, time or color; click the circle on a to-do to complete it; double-click empty space in the right column to create one.',

  // ---------- 植物描述（图鉴里出现的长句） ----------
  '枝头缀着星形果，木质沉实如铁，四季常青地守着海风':
    'Star-shaped fruit on every branch; its wood is heavy as iron, and it holds the sea wind all year round.',

  // ---------- 小森林补充 ----------
  '领取礼物': 'Claim gift',
  '今天的礼物已经领过了，明天再来': 'Today’s gift is already claimed — come back tomorrow',
  '只解锁了花草，今天只会出花草': 'Only flowers are unlocked, so today only flowers can appear',
  '长成会收进图鉴': 'grown ones join your Catalog',
  '本花园': 'in this garden',
  '这一株已经收进图鉴，土地空出来了，下一颗种子马上就到。':
    'This one is in your catalog — the plot is free and the next seed is on its way.',
  '这一格已经有植物了，换一个空格': 'This cell already has a plant — pick an empty one',
  // ---------- 日历补充 ----------
  '今天推进了什么？一句话就够': 'What moved today? One line is enough',
  // ---------- 浓缩版补词 ----------
  '天前': 'days ago',
  '看图鉴': 'Open catalog',
  // 花园页的类型短标签（TYPE_NAME）：树木 已在 dict.modules.js 里
  '花草': 'Flowers',
  '花草花园还空着': 'Flower garden is still empty',
  '全图鉴共 186 种，已种 0 株。种下后按卡上的限时天数完成，超时会回到土里；收下这株后土地立刻空出来，可以接着种下一株。':
    '186 species in the catalog, 0 planted. Planted ones must finish within the days shown on the card; miss it and the plant goes back to the soil. Once harvested, the spot frees up for the next one.',
  '共2座花草花园，共用这一间仓库；拖到花园里种植，拖回这里收回':
    '2 flower gardens share this one warehouse; drag a plant into a garden, drag it back to take it out.',
  '还没有收进图鉴的花草。': 'Nothing from the catalog in here yet.',
  '已摆 0 / 160 株': 'Placed 0 / 160',
  '种植格：20 列 × 8 排 = 160 格，六边形中间有 + 的是可种植位置；背景里的花丛和树林不铺格子。':
    'Grid: 20 columns × 8 rows = 160 cells. Hexes with a + can be planted; the bushes and trees in the background carry no grid.',
  '操作：专注长成后植物先进仓库，再把仓库卡片拖到带 + 的格子里。':
    'How: a grown plant goes to the warehouse first — then drag its card onto a cell with a +.',

  // ---------- 图鉴补充 ----------
  '限时 2 天': '2 days to finish',
  '限时 4 天': '4 days to finish',
  '限时 1 天': '1 day to finish',
  '共 186 种植物（含 58 种挑战奖励），已收集 0 种 · 累计 0 株。小森林里长成一棵，这里就多一格；仙子 9 株已并入特殊树木，不再单独成栏。':
    '186 species (including 58 challenge rewards), 0 collected · 0 grown in total. Every plant you raise in the forest fills another cell here; the 9 pixie plants are merged into special trees.',

  // ---------- 便签 ----------
  // 单字按钮（高/左/右/中/图）保持中文单字，见 core/markdown.js 的 data-i18n-skip 注释
  '便签 Markdown 格式': 'Note Markdown formatting',
  '高亮（==文字==）': 'Highlight (==text==)',
  '加粗（**文字**）': 'Bold (**text**)',
  '斜体（*文字*）': 'Italic (*text*)',
  '删除线（~~文字~~）': 'Strikethrough (~~text~~)',
  '下划线（__文字__）': 'Underline (__text__)',
  '有序列表，回车自动续号': 'Numbered list, Enter continues numbering',
  '左对齐（:::left 区块）': 'Align left (:::left block)',
  '右对齐（:::right 区块）': 'Align right (:::right block)',
  '居中（:::center 区块）': 'Center (:::center block)',
  '插入图片（从本地选择）': 'Insert image (pick from disk)',
  '插入表情（上下滚动选择）': 'Insert emoji (scroll to pick)',
  '一级标题': 'Heading 1',
  '二级标题': 'Heading 2',
  '三级标题': 'Heading 3',
  '高亮文字': 'Highlighted text',
  '加粗文字': 'Bold text',
  '斜体文字': 'Italic text',
  '删除文字': 'Strikethrough text',
  '下划线文字': 'Underlined text',

  // ---------- 小工具 ----------
  '随机正逆位': 'upright & reversed mix',
  '把问题先放在心里，洗牌后自己翻一张。牌只给你一个停顿和视角，不替你做决定。':
    'Hold the question in mind, shuffle, then turn one card. The card gives you a pause and an angle — not a decision.',
  '先想清楚问题': 'Know the question first',
  '凭第一直觉选牌': 'Pick on first instinct',
  '逆位也是线索': 'Reversed is a clue too',
  '洗牌，抽一张': 'Shuffle and draw',

  // ---------- 白板 ----------
  '0 张卡片 · 0 条连线 · 暂无流程步骤': '0 cards · 0 connectors · no steps yet',
  '先放一张流程卡，把下一步写下来；灵感来了就丢一张灵感卡在旁边。卡片支持 Markdown，也可以直接导入 Obsidian Canvas。':
    'Drop a step card and write the next move; when inspiration hits, add an idea card beside it. Cards support Markdown, and you can import an Obsidian Canvas.',
  '左键拖空白框选 · 右键拖动平移 · 双击空白新建流程卡 · Shift 多选后点“分组” · 拖四边端口连到目标端口 · 双击正文编辑，支持 $公式$':
    'Drag on empty space to select · right-drag to pan · double-click empty space for a step card · Shift to multi-select, then "Group" · drag an edge port onto a target port to connect · double-click body text to edit, $formulas$ supported',
  '分组': 'Group',

  // ---------- 白噪音 / Lofi / 直播 ----------
  '三页直接嵌在应用里：白噪音库挑环境声，Lofi 电台当背景，B 站直播看实时画面。三页都需要联网，登录状态和站点偏好会保留；白噪音 / Lofi 切页后仍可后台播放，B 站直播为省内存按需加载。':
    'Three pages are embedded in the app: an ambient sound library, a Lofi radio for background, and a live stream for real-time video. All three need a network connection; sign-in state and site preferences are kept. Ambient / Lofi keep playing in the background when you switch pages; the live stream loads on demand to save memory.',
  '播放按钮在网页里点一下即可。白噪音 / Lofi 正在播放时，切到任务、专注等页面仍会在后台响；B站直播默认切走就释放以省内存，想后台听直播可在上方勾选保留。Lofi 站点部署在海外，个别网络可能连不上；打不开时先点「新窗口打开」换浏览器或网络，也可以直接用 B站直播。B 站直播清晰度和登录状态由网页自己决定。':
    'Press play inside the page. Ambient / Lofi keep playing when you switch to Tasks or Focus; the live stream is released on leaving by default to save memory — tick keep-alive above to listen in the background. The Lofi site is hosted overseas, so some networks cannot reach it; if it fails, use "Open in new window" or the live stream instead. Stream quality and sign-in are decided by the site itself.',

  // ---------- 分隔符分段时的量词 ----------
  // 「进行中 2 个 · 明天 0 个」这类句子会先被分隔符拆开，数字和量词变成独立片段，
  // 量词单独翻成 a / items 都别扭（英文不靠量词），这里统一消掉，空格交给 polish()。
  '个': '',
  '张': '',
  '条': '',
  '株': '',
  '座': '',
  '滚轮': 'scroll wheel',
  '晴朗': 'Clear',

  // ---------- 设置页 ----------
  '侧边栏分组与顺序': 'Sidebar groups & order',
  '点分组名称即可重命名（最多 12 字）；番茄钟固定第一，先选分组再用上下按钮调整组内顺序':
    'Click a group name to rename it (12 characters max); Focus is always first — pick a group, then use the arrows to reorder inside it.',
  '番茄钟，固定第一位': 'Focus, always first',
  '当前已关闭，重新打开后仍保留在分组里': 'Turned off; it stays in its group when you turn it back on',
  '固定': 'Pinned',
  'GPU 硬件加速': 'GPU acceleration',
  '自动': 'Auto',
  'GPU 合成': 'GPU compositing',
  '合成': 'Compositing',
  '显卡': 'GPU',
  '驱动': 'Driver',
  '自动：能硬件合成就用硬件；驱动不给力或崩溃过先回退软件，连续 3 次软件启动后再试一次硬件。性能优先：强制硬件合成，连崩 3 次会临时降级。省内存：整条渲染走 CPU。改档需重启。':
    'Auto: use hardware compositing when available; fall back to software if the driver is weak or the app crashed, then retry hardware after 3 software launches. Performance first: force hardware compositing, stepping down temporarily after 3 crashes. Low memory: the whole pipeline runs on the CPU. Restart to apply.',
  '硬件合成': 'Hardware compositing',
  '软件渲染': 'Software rendering',
  '软件合成（硬件未启用）': 'Software compositing (hardware off)',
  '光栅化': 'Rasterization',
  '当前档位：自动。切换档位后需重启才生效。': 'Current mode: Auto. Restart to apply a different mode.',
  '当前是省内存档': 'Currently on the low-memory mode',
  '显卡驱动没能启用硬件合成': 'The GPU driver could not enable hardware compositing',
  '装好显卡驱动后切到「性能优先」并重启，就能重新尝试硬件加速。':
    'Install the GPU driver, switch to "Performance first" and restart to try hardware acceleration again.',
  '已切到性能优先：下次启动强制硬件合成': 'Switched to Performance first: hardware compositing from the next launch',
  '已切到自动：按显卡能力选择，崩溃过会自动回退':
    'Switched to Auto: picks by GPU capability and falls back after a crash',
  '性能优先': 'Performance first',
  '省内存': 'Low memory',

  // ---------- 天气 ----------
  '出门前先看一眼天气，再决定今天怎么安排。': 'Check the weather before heading out, then plan the day.',
  '自动定位': 'Auto locate',
  '重试': 'Retry',
  '降水概率': 'Rain chance',
  '120分钟内无降水': 'No rain in the next 120 min',
  '出门建议': 'Going-out tips',
  '未来 24 小时': 'Next 24 hours',
  '逐小时 · 温度与降水概率': 'Hourly · temperature and rain chance',
  '现在': 'Now',
  '向右滑动查看后面的时段；降水概率来自 MSN 逐小时预报。':
    'Slide right for later hours; rain chance comes from the MSN hourly forecast.',
  '能见度': 'Visibility',
  '气压': 'Pressure',
  '紫外线': 'UV',
  '月相': 'Moon',
  '往后 7 天': 'Next 7 days',
  '数据来自 MSN 天气；定位由 MSN 根据网络位置判断，可能不是你此刻的精确位置。':
    'Data from MSN Weather; its location is based on your network position and may not be your exact spot.',
  '更新于': 'Updated at',
  '白噪音 · Lofi': 'White Noise · Lo-fi',
  '大部晴朗': 'Mostly clear',
  '晴间多云': 'Partly cloudy',
  '局部多云': 'Partly cloudy',
  '优': 'Good',
  '良': 'Moderate',
  '轻度污染': 'Light pollution',
  '中度污染': 'Moderate pollution',
  '重度污染': 'Heavy pollution',
  '严重污染': 'Severe pollution',
  '低': 'Low',
  '中': 'Medium',
  '强': 'High',
  '北风': 'N wind',
  '东北风': 'NE wind',
  '东风': 'E wind',
  '东南风': 'SE wind',
  '南风': 'S wind',
  '西南风': 'SW wind',
  '西风': 'W wind',
  '西北风': 'NW wind',
  '盈凸月': 'Waxing gibbous',
  '亏凸月': 'Waning gibbous',
  '蛾眉月': 'Waxing crescent',
  '残月': 'Waning crescent',
  '上弦月': 'First quarter',
  '下弦月': 'Last quarter',
  '满月': 'Full moon',
  '新月': 'New moon',
  '今天可能有降水，出门带把伞，路上给自己留一点余量。':
    'Rain is possible today — take an umbrella and leave a little slack on the way.',
  '体感比实际气温高一些，出门穿透气的衣服，别闷出一身汗。':
    'It feels warmer than the number says — wear something breathable.',
  '早晚偏凉，出门加一件外套，别让手和脖子受凉。':
    'Chilly mornings and evenings — add a jacket and keep hands and neck warm.',
  '体感偏凉，出门记得穿够，专注前先让自己暖起来。':
    'It feels cold — dress warm and get comfortable before focusing.',
  '空气偏干，桌上放杯水，隔一会儿喝一口。': 'The air is dry — keep a glass of water at your desk.',
  '紫外线较强，外出记得防晒，别在太阳下久站。':
    'UV is strong — use sun protection and avoid standing in the sun.',
  '空气质量不太好，减少长时间户外活动，室内可以开净化器。':
    'Air quality is poor — cut long outdoor time and run a purifier indoors.',
  '空气质量一般，敏感人群少在户外久待。':
    'Air quality is so-so; sensitive people should keep outdoor time short.',
  '能见度较低，出门注意车流，别边走边看手机。':
    'Visibility is low — watch the traffic and stay off your phone while walking.',

  // ---------- 设置页：模块简介 ----------
  '随手记，可置顶与搜索': 'Quick notes you can pin and search',
  '随机数、骰子、答案之书和塔罗抽牌；独立小工具，关掉不影响计时':
    'Random numbers, dice, the answer book and tarot draws — standalone toys; turning them off does not affect timing',
  '抓取 MSN 天气，给出门前的建议；关掉不影响计时和任务':
    'Pulls the MSN forecast with advice before you head out — turning it off does not affect timing or tasks',
  '实验流程与灵感的自由画布': 'A free canvas for experiment flows and stray ideas',
  '恢复默认分组、名称与顺序': 'Restore default groups, names and order',
  '点击修改分组名称，留空恢复默认': 'Click to rename the group; leave it empty to restore the default',
  '在组内上移': 'Move up in group',
  '在组内下移': 'Move down in group',
  '新标签，例如「会议」，回车添加': 'New tag, e.g. “Meeting” — press Enter',
  '更新日志，可上下滚动': 'Changelog, scrollable',

  // ---------- 设置页：任务标签 ----------
  '任务标签': 'Task tags',
  '加几个自己用得上的分类，比如「工作」「学习」；最多 12 个':
    'Add up to 12 categories that fit your day — “Work”, “Study” and so on',
  '恢复默认标签': 'Restore default tags',

  // ---------- 设置页：数据与备份 ----------
  '每天第一次保存时会自动留一份当天备份，最多保留 14 天；「立即备份」随时手动存一份。恢复、清空或记录数量大幅减少时，覆盖前会再留一份快照。手动备份和旧版本升级前的快照同样只留最近 14 天，过期会自动删除，误操作仍能捞回来。':
    'The first save of each day keeps a backup, and backups stay for 14 days. “Back up now” saves one whenever you like. Restoring, clearing or a sharp drop in records takes another snapshot before overwriting. Manual backups and pre-upgrade snapshots also keep the last 14 days, so a wrong click is still recoverable.',

  // ---------- 设置页：关于 ----------
  '运行方式': 'Runtime',
  '快捷键': 'Shortcuts',
  '空格 = 开始 / 暂停；Ctrl+Alt+Space 全局生效；Ctrl+Alt+N = 便签小窗':
    'Space = start / pause; Ctrl+Alt+Space works globally; Ctrl+Alt+N = note window',
  'TomaPlan · 面向日常专注与学习工作的模块化工具。没有账号、没有云同步，所有记录都在你自己的电脑里。':
    'TomaPlan · a modular tool for everyday focus and study. No accounts, no cloud sync — every record stays on your own computer.',

  // ---------- 专注模式浮层 ----------
  '草地晨光': 'Meadow Morning',
  '草塘暖阳': 'Sunlit Pond',
  '海底静水': 'Still Water',
  '雪原初雪': 'First Snow',
  '选择专注背景': 'Choose a focus backdrop',
  '退出专注模式': 'Exit focus mode',
  '退出专注模式（Esc）': 'Exit focus mode (Esc)',
  '今天的地还空着，去小森林种一棵吧': 'The ground is empty today — go plant one in the forest',
  '一株植物，一段安静的时间': 'One plant, one quiet stretch of time',

  // ---------- 设置页：更新日志标题（条目本身按约定不翻译） ----------
  '更新日志': 'Changelog',
  '只记能感觉到的变化': 'Only the changes you can feel',
  '当前': 'Current',

  // ---------- 工具页：塔罗抽牌弹层 ----------
  '塔罗': 'Tarot',
  '塔罗抽牌': 'Tarot draw',
  '塔罗 · 一张牌': 'Tarot · One card',
  '洗牌，然后选一张': 'Shuffle, then pick one',
  '牌已经翻开': 'The card is turned over',
  '已经随机洗好 7 张牌，凭直觉点一张翻开。': 'Seven cards are already shuffled; trust your instinct and turn one over.',
  '正逆位在点开前已经随机定好，不会因为你看不看而改变。':
    'Upright or reversed is fixed before you look; it will not change either way.',
  '牌已经翻开，先看第一眼的感觉，再读下面的提示。':
    'The card is open: notice your first reaction, then read the notes below.',
  '选牌小贴士': 'Picking tips',
  '先在心里把问题说清楚，越具体越好。': 'Put the question clearly in your mind first — the more specific the better.',
  '同一件事一天抽一次就够了，别用抽牌代替行动。': 'One draw a day per question is enough; do not let cards replace action.',
  '逆位不是坏牌，它只是提醒你哪里卡住了。': 'Reversed is not a bad card; it only points to where you are stuck.',
  '牌面是一面镜子，不是命令；决定仍然在你手里。': 'The card is a mirror, not an order; the decision is still yours.',
  '逆位': 'Reversed',
  '正位': 'Upright',
  '给你的提示': 'For you',
  '再洗一张': 'Shuffle again',
  '收好牌': 'Put the cards away',
  '塔罗是自我反思的镜子，不替代医疗、法律、财务等专业意见。':
    'Tarot is a mirror for self-reflection; it does not replace medical, legal or financial advice.',
  '关闭塔罗抽牌': 'Close the tarot draw',

  // ---------- 花园页：挑战中心 ----------
  '挑战中心': 'Challenge Center',
  '查看档位': 'View tiers',
  '继续积累进度': 'Keep going',
  '明年再开放': 'Reopens next year',
  '还没抽到': 'Not drawn yet',
  '本期已结束': 'Ended',
  '一次性': 'One-off',
  '活动不累计': 'Does not carry over',
  '起点': 'Start',
  '目标': 'Goal',
  '终赏': 'Final reward',
  '下一株': 'Next plant',
  '不限时': 'No time limit',
  '连续自然日': 'Consecutive days',
  '自然周': 'Calendar week',
  '可领档位': 'Claimable',
  '待处理': 'Pending',
  '有可领': 'Claimable',
  '常驻与进行中': 'Standing & running',
  '常驻挑战与正在进行的活动': 'Standing challenges and events that are running now',
  '本期已结束，等待下一次开放': 'Ended — waiting for the next opening',
  '这个分类暂时没有挑战': 'No challenges in this group yet',
  '点击卡片查看档位与领取': 'Tap a card to see its tiers and claim',
  '速览': 'Overview',
  '本赛季专注': 'Focus this season',
  '每份礼物都抽一次当季植物，抽到什么就直接种下': 'Each gift draws one seasonal plant and plants it right away',
  '种子包 · 种植机会': 'Seed pack · a chance to plant',
  '不是直接发一株植物；土地空出来后再种下，种下才开始生长。':
    'This is not a ready plant: plant it once a plot frees up, and it only starts growing then.',
  '种子包先存着 · 土地空了再种 · 礼物逐份打开':
    'Seed packs keep until you have room · open gifts one at a time',
  '种下种子': 'Plant the seed',
  '土地占用时不能覆盖当前植物；种子包会一直留着':
    'A planted plot cannot be overwritten; the seed pack stays until you have room.',
  '把种子包种到土地，种下后开始生长': 'Plant the seed pack and it starts growing',
  '礼物奖励 · 已入账': 'Gift reward · banked',
  '每打开一份抽一次当季礼物；一份一弹，关闭后自动下一份。':
    'Each opening draws one seasonal gift; they open one at a time.',
  '礼物池还没有当季已解锁植物。': 'The gift pool has no unlocked seasonal plants yet.',
  '礼物池还没有当季已解锁植物，先去种一棵再来':
    'The gift pool has no unlocked seasonal plants yet — plant one first',
  '先去种一棵当季植物，礼物池才会长出来': 'Plant a seasonal plant first and the pool will grow',
  '等待礼物池': 'Waiting for the pool',
  '逐份打开，关闭后自动下一份': 'Opens one at a time; closing moves to the next',
  '种子包与待领奖励': 'Seed packs and pending rewards',
  'VII 加赠 · 每 9 小时 1 份每日礼物 · 无上限': 'VIII bonus · 1 daily gift per extra 9 h · no cap',
  '达到段位 VIII 后，每再专注 9 小时获得 1 份，无上限':
    'After reaching rank VIII, every further 9 hours of focus grants 1 more, with no cap.',
  '已经达到本赛季最高段位': 'You are already at the highest rank this season',
  '按本赛季累计专注分钟晋级。': 'Ranks climb with focus minutes accumulated this season.',
  '奖励以档位为准': 'Rewards follow each tier',
  '领取': 'Claim',
  '领取一份': 'Claim one',
  '打开 1 份段位 VIII 加赠的每日礼物；不占每日礼物次数':
    'Open one rank VIII bonus daily gift; it does not use your daily gift count',
  '等待开放': 'Not open yet',
  '开放后开始累计': 'Counting starts when it opens',
  '赛季奖励': 'Season rewards',
  '赛季奖励已领取': 'Season rewards claimed',
  '当前段位': 'Current rank',
  '段位': 'Rank',
  '段位赛': 'Ranked Season',
  '返回挑战中心': 'Back to Challenge Center',
  '关闭挑战中心': 'Close the Challenge Center',
  '关闭挑战详情': 'Close challenge details',
  '挑战内容': 'What this challenge is',
  '统计口径与玩法': 'How it counts',
  '全部挑战': 'All challenges',
  '全部': 'All',
  '已结束': 'Ended',
  '暂无': 'None yet',
  '每个星期对应一种花仙子。活动期内的每个对应星期都能来抽：当天专注满 2 小时可抽 1 次，同一天只能抽一次；下周这个花会再次开放。':
    'Each weekday belongs to one flower pixie. During the event you can draw on that weekday: focus 2 hours that day for one draw, once per day; the flower opens again next week.',
  '每周对应花都会重新开放；同一天只能抽一次':
    'Each weekday flower reopens weekly; only one draw per day',
  '每周一刷新，失败重试本周': 'Resets every Monday; a missed colour retries the same week',
  '七色花瓣从现在这周开始计算': 'Seven Petals counts from this week on',
  '七色花瓣 · 从哪一周开始': 'Seven Petals · which week it starts',
  '自然周周一–周日': 'Calendar week, Monday to Sunday',
  '仙子挑战不在开放时间内': 'This pixie challenge is outside its open hours',
  '今天还没专注满 2 小时': 'Not yet 2 hours of focus today',
  '今天已经抽过了，明天再来': 'Already drawn today — come back tomorrow',
  '已经抽过，下周同一天再来': 'Already drawn — come back the same weekday next week',
  '在等你': 'waiting for you',
  '专注满 2 小时，按钮就会亮起': 'Focus 2 hours and the button lights up',
  '抽奖失败，稍后再试': 'Draw failed, try again later',
  '领取失败，稍后再试一次': 'Claim failed, try again later',
  '这个档位已经领过了': 'This tier is already claimed',
  '这个档位已经过期了': 'This tier has expired',
  '还没达到这个档位': 'This tier is not reached yet',
  '这个档位没有奖励': 'This tier has no reward',
  '待领取奖励已满，先处理一下旧奖励': 'Pending rewards are full — clear some first',
  '档位不存在': 'Tier not found',
  '挑战不存在': 'Challenge not found',
  '暂时不能领取': 'Cannot claim right now',
  '等地空出来': 'waiting for a free plot',
  '礼物奖励已满': 'Pending gifts are full',
  '这份礼物已经打开了': 'This gift is already open',
  '礼物暂时打不开，稍后再试': 'The gift cannot open right now, try again later',
  '礼物已经不在队列里了，刷新一下挑战中心': 'That gift is no longer queued — refresh the Challenge Center',
  '这一份加赠已经领过了，继续专注 9 小时会再有 1 份':
    'This bonus is already claimed; another 9 hours of focus earns the next one',
  '先把当前弹窗关掉，再打开礼物': 'Close the current dialog first, then open the gift',
  '先把当前的弹窗关掉，再打开挑战中心': 'Close the current dialog first, then open the Challenge Center',
  '土地还占着，种子包先留着，等地空出来再种':
    'The plot is still taken; the seed pack waits until one frees up',
  '土地空出来后才能种下': 'Plant once a plot frees up',
  '土地空出来才能种': 'Plant once a plot frees up',
  '种子包暂时种不下，稍后再试': 'The seed pack cannot be planted right now, try again later',
  '还没有可选的土地': 'No plot available yet',
  '开始失败，稍后再试': 'Could not start, try again later',
  '无日期挑战一次性；带日期活动按年刷新。植物奖励发的是种子包，不占土地，等地空了再种。':
    'Dated events refresh yearly; undated challenges are one-off. Plant rewards arrive as seed packs, take no plot until planted.',
  '14 类挑战按状态分组，仙子挑战按星期单独开放；植物奖励发种子包，土地空了再种，段位与档位仍在卡内领取，礼物逐份打开。':
    'The 14 challenges are grouped by state; pixie challenges open weekday by weekday. Plant rewards come as seed packs you plant when a plot frees up; ranks and tiers are claimed in their cards, and gifts open one by one.',
  // 仙子挑战的花名（不在图鉴里，单独补）
  '铁线莲': 'Clematis',
  '酸模': 'Sorrel',
  '落叶松': 'Larch',
  '毛茛': 'Buttercup',
  '绣线菊': 'Spiraea',
  '腊梅': 'Wintersweet',
  '虎皮花': 'Tigridia',
  '种子包': 'seed pack',
  '每日礼物': 'daily gifts',
  '无上限': 'no cap',
  'VIII 加赠': 'VIII bonus',
  '挑战礼物': 'Challenge gift',
  '本季已收': 'Collected this season',
  '待领': 'Pending',
  '已收': 'Collected',
  '加赠': 'Bonus',
  '抽一次': 'Draw once',
  '去抽仙子': 'Draw a pixie',
  '仙子挑战': 'Pixie challenge',
  '本周开放': 'Open this week',
  '本期': 'This event',
};
