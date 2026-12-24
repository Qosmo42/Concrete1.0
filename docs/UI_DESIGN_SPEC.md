# 《网上柳州 / LIUZHOU ONLINE》UI 设计系统规范（唯一基准版）

> **强制生效范围**：`src/ui/`、`src/game/` 与 `index.html` 中所有新增、改版 UI 界面（含 HUD、车库、杂货铺、赛事、NPC 对话、O2O 核销券/二维码弹窗、可进旗舰店交互、多人联机大厅与排行榜）。  
> **全局单一 Token 真源**：[`src/ui/ui-tokens.css`](../src/ui/ui-tokens.css)（已由 `index.html` 全局加载，所有新 UI 直接引用 `--lz-*` 变量与 `.lz-*` 原语类，严禁自行发明第三套配色或风格）。

---

## 一、视觉定位与禁用清单

### 1. 确立画风：**现代二次元轻潮 × 硬轮廓漫画感（Anime Neo-Pop）**
与游戏内 3D 渲染（高明度晴朗天空、卡通轮廓描边、明快马卡龙/五菱街景）严格同频：
- **轻盈高明度**：面板主体采用云白（`#f4f6f9`）与纯白（`#ffffff`），不抢 3D 城景风头；
- **硬朗漫画轮廓**：用 `2px`–`2.5px` 炭黑（`#14181f`）描边 + 零弥散硬偏移投影（`3px 3px 0` / `5px 5px 0`），一眼立住潮玩二次元辨识度；
- **电光青柠点睛**：全站唯一主高亮色为荧光青柠（`#ccf73a`），形成“白底黑框青柠标”的强品牌视觉锚点。

### 2. 严格禁止（Anti-Patterns）
- ❌ **严禁**退回早期深色半透明毛玻璃 HUD（`rgba(16,26,30,0.6)` + 细白发光边）——该早期对照方案已作废清理；
- ❌ **严禁**紫蓝赛博朋克霓虹渐变、大面积重黑弥散阴影、多色彩虹按钮；
- ❌ **严禁**任何系统 Emoji（🚗🎉🔥💰✅❌ 等）——所有图标统一使用 `viewBox="0 0 20 20"` 的纯手写线性 SVG 或 Canvas 2D 粗黑描边日漫插画；
- ❌ **严禁**异地残留文案（如非柳州地名/外地车牌），统一使用柳州本地生活语境（柳币 `¥`、`桂B`、风情港、五星街、马鞍山、螺蛳粉等）；
- ❌ **严禁**业务模块私自写 `z-index: 9999` 抢层级。

---

## 二、色彩 Token 规范（全部定义于 `src/ui/ui-tokens.css`）

| Token | 色值 | 用途 | 对比度铁律 |
| :--- | :--- | :--- | :--- |
| `--lz-bg` | `#f4f6f9` | 大型 Modal 外壳主底（可叠顶部极淡青柠径向晕） | 配 `--lz-ink` 文字 |
| `--lz-white` | `#ffffff` | 信息卡片、胶囊按钮、列表项、输入框聚焦态 | 配 `--lz-ink` / `--lz-sub` |
| `--lz-surface-soft` | `#eef2f7` | 次级底槽、进度条轨道、未聚焦输入框 | 配 `--lz-ink` / `--lz-sub` |
| `--lz-border-soft` | `#cbd5e1` | 卡片内部分隔线、次级未激活边框 | 不作主容器外框 |
| `--lz-ink` | `#14181f` | **主炭黑**：主外框描边、标题、深色胶囊、硬投影 | 配 `--lz-white` 或 `--lz-lime` |
| `--lz-sub` | `#5b6675` | 副标题、正文说明、次级参数 | 仅在浅底上使用 |
| `--lz-muted` | `#677384` | 弱注释、占位符、禁用文字 | 仅在浅底上使用 |
| `--lz-lime` | `#ccf73a` | **品牌主高亮**：主 CTA、选中态、键帽高亮、偏移投影 | **必须配 `#14181f` 黑字，严禁配白字** |
| `--lz-lime-hi` | `#dbff5c` | 主按钮 Hover 态 | 配 `#14181f` 黑字 |
| `--lz-jade` | `#00b894` | 柳江翠绿：成功、在线、已拥有、核销通过 | 浅底 `--lz-jade-bg` (`#e6faf4`) + 深字 `--lz-jade-ink` (`#0c6b58`) |
| `--lz-coral` | `#ff4d5a` | 珊瑚红：危险操作、警告、限时、热门、退出 | 配 `--lz-white` 白字 |
| `--lz-gold` | `#f59e0b` | 琥珀金：柳币、冠军奖杯、特权徽章、星级 | 浅底 `--lz-gold-bg` (`#fff8e6`) 配 `--lz-ink` |
| `--lz-sky` | `#dff0f8` | 小地图水域底、晴空插画辅助底 | — |

---

## 三、字体、圆角、描边与投影阶梯

### 1. 字体排版
- **UI 正文与按钮**（`--font-ui`）：`"DM Sans", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif`
  - 按钮/标签字重统一 `800`，关键徽章/键帽 `900`，正文 `600`–`700`；
- **大号数字 / 速度 / 计时 / 标题编号**（`--font-display`）：`"Barlow Condensed", "DIN Condensed", "Arial Narrow", "PingFang SC", sans-serif`
  - 所有动态数值（速度、计时、柳币、距离、倒计时）**必须**加 `font-variant-numeric: tabular-nums` 防止数字跳动抖宽。

### 2. 描边与圆角
| 组件层级 | 边框 | 圆角 Token | 投影 Token |
| :--- | :--- | :--- | :--- |
| 大型全屏/半屏 Modal 外壳（车库、商店、O2O 卡包） | `2.5px solid var(--lz-ink)` | `--lz-r-xl` (`20px`) | `--lz-shadow-lg` (`8px 8px 0 rgba(20,24,31,.20), 0 24px 56px rgba(15,22,34,.20)`) |
| 标准内容卡片 / 对话框 / 结算弹窗 | `2px solid var(--lz-ink)` | `--lz-r-lg` (`16px`) | `--lz-shadow-md` (`5px 5px 0 rgba(20,24,31,.18)`) |
| 紧凑信息块 / 工具条 / 表单区 | `2px solid var(--lz-ink)` | `--lz-r-md` (`12px`) | `--lz-shadow-sm` (`3px 3px 0 rgba(20,24,31,.16)`) |
| 按钮 / Tab / 输入框 | `2px solid var(--lz-ink)` | `--lz-r-sm` (`9px`) | 主按钮 `--lz-shadow-ink` / 深按钮 `--lz-shadow-lime` |
| 小标签 / 键帽 `kbd` / 角标 | `1.5px solid var(--lz-ink)` | `--lz-r-xs` (`6px`) | 无或 `--lz-shadow-xs` |
| 状态胶囊 / 圆形关闭按钮 / 头像 | `2px solid var(--lz-ink)` | `--lz-r-pill` (`999px`) | `--lz-shadow-xs` (`2px 2px 0 rgba(20,24,31,.14)`) |

### 3. 统一微动效
- 统一缓动：`--lz-ease: cubic-bezier(0.2, 0.8, 0.2, 1)`，弹窗入场 `0.18s` 轻缩放（`scale(0.985) → 1`）；
- 按钮 Hover：向上轻抬 `translateY(-1px)` + 硬阴影加深 `1px`；Active：`translate(1px, 1px)` 按压回弹；
- 圆形关闭按钮（`.lz-close`）：Hover 背景切换 `--lz-lime` 并顺时针旋转 `90deg`。

---

## 四、图标与 3D 展台 / 缩略图铁律（Garage 3D Studio UI Standard）

1. **小型线性功能图标**：按钮、页签、状态徽章等小型功能图标统一使用内联 `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7~2.0" stroke-linecap="round" stroke-linejoin="round">`，尺寸 `16px`–`20px`，禁止混用不同线宽套图或任何系统 Emoji；**严禁将平面线性小图标放大充当 3D 实物/奖品/设备展示图**。
2. **弹窗 3D 实时展台铁律（强制对齐车库与柳州生活中心标准）**：
   - 凡涉及**商店、扭蛋机、图鉴收藏、请客流水席、赛事奖杯、载具、高定潮牌、萌宠、房产、私家船坞或活动道具**的展示/抽取/兑换/结算弹窗，**必须**接入 [`src/ui/LiveStudioViewport.js`](../src/ui/LiveStudioViewport.js)：
     - 主舞台挂载交互式 360° 实时 3D 转盘（`createLiveStudioViewport`，复用主引擎唯一 `engine.renderer`，**0 第二个 `WebGLRenderer`**，支持拖拽旋转、亮/暗展厅切换与 `isShared()` 安全释放，关闭弹窗或切换页签立即停用释放）；
     - 列表/图鉴卡片必须使用真实 3D 离屏棚拍缩略图（`captureStudioThumbnail` / `getCachedStudioThumbnail` 或 [`src/ui/GarageThumbnailStudio.js`](../src/ui/GarageThumbnailStudio.js)），直接调用规范 3D 资产工厂渲染，保证 UI 预览与 3D 城市实景 1:1 一致。
   - ❌ **严格禁止**：严禁使用简陋平涂 Canvas 2D 剪贴画/火柴人涂鸦/简易几何图标充当扭蛋机、奖品图鉴、请客圆桌或冠军奖杯的展示画面！
3. **室外玩法场地统一规划联动**：大地图（`M`）快捷传送点与玩法弹窗传送坐标必须对齐 [`src/map/CityVenueMasterPlan.js`](../src/map/CityVenueMasterPlan.js)（所有固定玩法设施必须贴建筑/滨江/夜市边缘落位并配备 `buildVenueMicroPlazaSurround` 景观微广场，严禁裸放空地）。

---

## 五、HUD 屏幕分区铁律（零重叠协议）

为防止后续玩法叠加导致 HUD 打架，全屏划分为 5 个互不侵犯的锚点区：

| 区域 | 占据模块 | 规则 |
| :--- | :--- | :--- |
| **左上角** (`left:22px; top:20px`) | 108px 圆形罗盘小地图 + 当前区域名/时间天气 | 永久预留 `320×125px`，任何弹窗通知不得压盖 |
| **顶部正中** (`top:18px; center`) | 赛事顶栏（马鞍山 / 柳江冲冲冲）、导航横幅、轻提示 Toast | 同一时刻只显示 1 条主横幅；Toast 浮于其下不挡视中线 |
| **右上角** (`right:22px; top:20px`) | 柳币余额胶囊 + 快捷图标键（`J` 任务 / `B` 商店 / `U` 车库 / `P` 拍照 / `Esc` 菜单） | 紧凑单排；新增系统入口优先折叠进 `Esc` 菜单或合并到现有 5 键内，**禁止无限横向加长** |
| **底部正中** (`bottom:18–112px`) | 底部按键提示条 + 载具速度表 + `F` 交互胶囊 + 赛事解说条 | 保持画面中心 60% 视野纯净通透 |
| **全屏模态层** | 车库 / 商店 / 大地图 / NPC / O2O 核销 / 登录 | 打开任意全屏模态层时**互斥关闭其他全屏模态层**，并释放指针锁 |

---

## 六、官方 Z-Index 注册表（与 `src/ui/ui-tokens.css` 100% 同步）

| 层级 | Token | 归属模块 |
| :---: | :--- | :--- |
| `20` | `--lz-z-hud` | `#lz-hud` 常驻 HUD 根容器 |
| `25` | `--lz-z-topbar` | 右上角状态与功能胶囊、`#dev-bar` |
| `28` | `--lz-z-start` | `StartMenu.js` 开屏主菜单 |
| `32` | `--lz-z-interact` | 场景 `F` 键交互提示胶囊 |
| `33` | `--lz-z-danmaku` | 柳江冲冲冲弹幕层 |
| `34` | `--lz-z-toast` | Toast 轻提示 / 导航提示 |
| `35` | `--lz-z-commentary` | 主持人实时解说条 |
| `36` | `--lz-z-race-hud` | 马鞍山赛道 / 柳江冲冲冲顶部状态条 |
| `40` | `--lz-z-controls` | 底部速度表与快捷键提示条 |
| `42` | `--lz-z-photo` | 拍照模式取景与底栏 |
| `44` | `--lz-z-countdown` | 赛事 3-2-1 倒计时 |
| `48` | `--lz-z-garage` | `GarageMenu.js` 车库 |
| `49` | `--lz-z-worldmap` | `M` 键全城大地图 |
| `50` | `--lz-z-pause` | `Esc` 暂停菜单 |
| `52` | `--lz-z-creator` | `CharacterCreator.js` 3D 捏脸 |
| `54` | `--lz-z-npc` | 街头互动 / 俱乐部菜单预留层 |
| `55` | `--lz-z-emote` | `EmoteWheel.js` 表情轮盘 / 照片预览 |
| `56` | `--lz-z-modal` | `LifestyleHubModal.js` 生活中心 / 赛事报名 / `O2OMerchantModal.js` O2O 核销券弹窗 |
| `57` | `--lz-z-result` | 赛事通关结算 / 领奖弹窗 |
| `60` | `--lz-z-auth` | `AuthModal.js` 账号登录注册 |
| `1000` | `--lz-z-loading` | `#loading` 进城实景加载屏 |
| `9990` | `--lz-z-cutscene` | 办证大厅过场 / 证件照特写 |

---

## 七、新增 UI 合入前必检清单

每次新增任何 UI 组件（如 O2O 核销卡、旗舰店点单台、联机大厅），交付前必须全部打钩：
- [ ] 直接使用 `var(--lz-*)` 与 `.lz-shell / .lz-card / .lz-btn / .lz-badge / .lz-close / .lz-kbd`，零自造色板；
- [ ] 青柠底（`--lz-lime`）严格配炭黑字（`--lz-ink`），无白字配青柠底；
- [ ] 全文件 **0 系统 Emoji**，所有小型功能图标为统一 `20×20` 线性 SVG；
- [ ] **3D 展台与棚拍铁律**：涉及道具/扭蛋/流水席/奖杯/载具/服饰/萌宠/房产/船坞的弹窗均接入 `LiveStudioViewport.js`（`createLiveStudioViewport` + `captureStudioThumbnail`/`getCachedStudioThumbnail`，复用单一 `engine.renderer`，零简陋 2D 涂鸦 clipart）；
- [ ] `z-index` 严格取自第六节注册表，且与现有全屏弹窗互斥关闭；
- [ ] 动态数字开启 `font-variant-numeric: tabular-nums`；
- [ ] 在 `1280×720` 与窄屏视口下无溢出、无挡住左上小地图与右上资产胶囊，并通过 Playwright 截图目视复验。
