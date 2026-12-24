# TomaPlan Android 移植交接文档

> 状态：方案交接，尚未正式开工  
> 日期：2026-12-06  
> 桌面基线：TomaPlan `2.5.15`，交付包 `-124`，Git `82570f6`，标签 `v2.5.15-124`  
> 目标：Android 端先做“日常可用、数据不丢、后台计时可靠”的稳定版，再逐步扩展；桌面端继续保持维护冻结，不因 Android 移植新增功能。

---

## 0. 结论先行

| 问题 | 结论 |
|---|---|
| Electron 能否直接打包 Android | 不能。`-124` 不能原样变成 APK。 |
| 推荐路线 | **Capacitor 复用现有 `app/` Web UI**，不推荐 Flutter / React Native 重写。 |
| 复用比例 | 业务逻辑与页面结构约 **60%–75%**；桌面主进程、托盘、窗口、快捷键、文件框等平台能力需重写。 |
| 手机端范围 | 先做专注、任务、倒数日、统计、设置；实验白板、天气、小工具、白噪音 / Lofi 不上手机。 |
| 数据共享 | 先手动导出 / 导入，再做 **WebDAV 快照同步**；不要直接把 `store.json` 放网盘让两端同时改。 |
| 稳定化节奏 | 每个里程碑都必须有可回滚 APK、真机验收和桌面回归，不把稳定化留到最后。 |
| 当前环境 | 本机已装 Node `22.23.2`、npm `10.9.8`、Git；**未发现 Android Studio、Android SDK、JDK、adb、Gradle**，开工前需先补环境。 |

**一句话：Android 端值得做，但应按“独立产品线”管理，不要把它当成桌面版的一次重新打包。**

---

## 1. 当前桌面基线

### 1.1 代码与产物

| 项目 | 当前值 |
|---|---|
| 工程根 | `C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2` |
| 桌面版本 | `2.5.15` |
| 当前安装包 | `dist\TomaPlan-win32-x64-20261206-124` |
| 正式 zip | `dist\TomaPlan-2.5.15-win32-x64-20261206-124.zip` |
| Git | `main` 最新 `82570f6`，工作区干净；标签 `v2.5.15-124` |
| 运行方式 | Electron `41.7.1` + 原生 ES Module，无构建步骤，无第三方运行时依赖 |
| 数据存档 | `%APPDATA%\YanTuTomato\data\store.json` |
| 数据 schema | `SCHEMA_VERSION = 8` |
| 真实数据规模 | 56 条 sessions、17 个任务、7 个倒数日 |

### 1.2 前端规模

| 项目 | 数量 / 大小 |
|---|---|
| `app/` JavaScript | 49 个文件，约 1.17 MB |
| `app/` CSS | 21 个文件，约 317 KB |
| `app/` HTML | 2 个文件，约 15 KB |
| `app/assets/` | 1220 个文件，约 60.4 MB |
| 已注册模块 | 13 个：专注、任务、统计、日历、倒数日、小森林、图鉴、小工具、天气、便签、白板、白噪音、设置 |
| 平台桥接 | `preload.js` 暴露 `window.ff`，约 30 多个方法 |

### 1.3 现有 UI 的现实

现有 CSS 主要按桌面宽度设计，只有 `focus.css` 里有少量 `max-width: 620px` 和 `max-height: 620px` 适配。**不能指望把桌面页面直接缩小就能在手机上用**，手机端必须单独做壳层和逐页布局调整。

---

## 2. 手机端产品范围

### 2.1 P0：首个可用版本

| 模块 | 手机端要求 |
|---|---|
| 专注 | 开始 / 暂停 / 继续 / 放弃 / 结束；任务选择；番茄与正计时；今日记录；完成结算。 |
| 任务 | 增删改、完成 / 撤销、标签、预计番茄、重复任务；手机端单手可操作。 |
| 倒数日 | 增删改、置顶 / 排序、到期提醒。 |
| 统计 | 本周 / 本月 / 全部核心数字、热力图、任务占比；图表可横向滚动，不强行压缩。 |
| 设置 | 计时参数、主题、通知、数据导出 / 导入、备份恢复、关于。 |
| 本地数据 | `store.json` 读写、自动备份、损坏保护、恢复前快照。 |
| 后台计时 | 切后台、锁屏、进程被系统回收后，时间仍能正确结算。 |

### 2.2 P1：稳定后追加

- 日历页与时间轴便签。
- 便签。
- 手动导出 / 导入的二维码辅助。
- WebDAV 快照同步。
- 崩溃日志导出与“发送诊断信息”。

### 2.3 P2：可选，不阻塞首个版本

- 小森林与图鉴。
- 挑战中心。
- 花园分享图。
- 桌面版已有的周报分享图。

### 2.4 明确不上手机

以下模块不进入 Android 首批范围，也不参与首批同步：

- 实验白板。
- 天气。
- 小工具（含实验类工具）。
- 白噪音 / Lofi / B 站直播。
- 桌面托盘、全局快捷键、便签悬浮小窗、窗口置顶、开机自启、GPU 档位。

> 这里的“不上手机”指不进入手机端功能范围，不是指应用商店上架策略。

---

## 3. 复用评估

| 层 | 复用程度 | 处理方式 |
|---|---:|---|
| 数据模型、`store`、`timer`、统计选择器 | 80%–90% | 直接复用；只改平台存储和通知适配。 |
| 模块业务逻辑 | 60%–75% | 保留 `app/modules/*`，通过能力检测跳过桌面专属调用。 |
| 页面 DOM 结构 | 60%–70% | 保留结构，手机端用独立 CSS 重排。 |
| CSS | 30%–40% | 复用 tokens、颜色、卡片和按钮基础；布局、导航、弹窗需重写。 |
| `preload.js` / `main.js` | 0% | Electron 专用，不能复用；在 Android 侧实现同名 `window.ff` 适配。 |
| 植物 / 背景素材 | 100% 可用 | 但 60.4 MB 全量进 APK 偏大，手机首版只带 P0 需要的素材。 |
| QA 脚本 | 30%–50% | Electron 驱动脚本不能直接跑；逻辑断言可改为浏览器 / WebView 测试。 |

**关键原则：不要复制一份 `app/` 给 Android。** 复制会立刻产生两套业务代码，后续修一个 bug 要改两遍，稳定化会失控。

---

## 4. 目标架构

```text
forest-focus-v2/
├─ app/                         # 共享 Web UI，桌面和 Android 共用
│  ├─ core/
│  │  ├─ platform.js            # 新增：平台适配入口
│  │  ├─ storage.js             # 复用，继续只依赖 window.ff
│  │  ├─ timer.js               # 复用，增加后台恢复钩子
│  │  └─ ...
│  ├─ platform/
│  │  └─ android.js             # 新增：Capacitor 实现的 window.ff
│  ├─ mobile/
│  │  └─ shell.css              # 新增：手机壳层与逐页适配
│  └─ modules/                  # 现有业务模块，尽量不改
├─ android/                     # 新增：Capacitor Android 工程
├─ capacitor.config.json        # 新增
└─ ...
```

### 4.1 平台适配入口

`boot.js` 启动时先确认平台：

```js
if (!window.ff && window.Capacitor?.isNativePlatform?.()) {
  const { installAndroidBridge } = await import('../platform/android.js');
  await installAndroidBridge();
}
```

- 桌面：`preload.js` 先注入 `window.ff`，走原逻辑。
- Android：没有 `preload`，由 `android.js` 安装同名 `window.ff`。
- 业务模块继续调用 `window.ff.loadStore()`、`window.ff.notify()` 等，不直接判断 Electron / Capacitor。

### 4.2 平台能力声明

在 `window.ff` 上增加只读能力表，供 UI 判断：

```js
window.ff.capabilities = {
  platform: 'android',
  fileStore: true,
  backup: true,
  notifications: true,
  backgroundTimer: true,
  shareImage: false,
  tray: false,
  hotkeys: false,
  miniNotes: false,
  weather: false,
  gpuPanel: false,
  modules: ['pomodoro', 'tasks', 'ddl', 'stats', 'settings'],
};
```

现有代码大量使用 `typeof window.ff.xxx === 'function'` 做保护，这个习惯要继续保留。**不支持的方法宁可不定义，也不要返回假成功。**

### 4.3 模块装载过滤

当前 `boot.js` 的 `MODULE_LOADERS` 会加载全部 13 个模块。Android 首版应在 import 之前过滤，而不是加载后再隐藏：

```js
const allowed = new Set(window.ff.capabilities.modules);
const loaders = MODULE_LOADERS.filter(item => allowed.has(item.id));
```

这需要把 `MODULE_LOADERS` 从“函数数组”改成 `{ id, load }` 结构。改动很小，但必须同时回归桌面 13 页。

---

## 5. `window.ff` 平台契约

### 5.1 P0 必须实现

| 方法 | Android 实现 | 返回 / 注意 |
|---|---|---|
| `loadStore(opts)` | `Filesystem.readFile` 读 `store.json` | 返回 `{ ok, data, path, backup, corruptBackup, corruptBackupFailed }`。 |
| `saveStore(text, reason)` | 临时文件写入后 `rename` 覆盖 | 原子写；失败返回 `{ ok:false, error }`。 |
| `notify(payload)` | `LocalNotifications` | 需要 Android 13+ `POST_NOTIFICATIONS` 权限。 |
| `setKeepAwake(on, mode)` | 原生 WakeLock / 前台服务 | 只在专注运行时持有；暂停、休息、退出必须释放。 |
| `setTheme(theme)` | `StatusBar` + WebView 主题 | 不改业务数据。 |
| `openExternal(url)` | `Browser.open` 或系统 Intent | 只允许 http / https。 |
| `exportWrite(text)` | 系统文件选择器 + 写入 | 返回 `{ ok, filePath, canceled }`。 |
| `importRead()` | 系统文件选择器 + 读取 | 返回 `{ ok, text, canceled, error }`。 |
| `backupNow(snapshot)` | 写 `backup/` 快照 | 返回 `{ ok, file, error }`。 |
| `backupStatus()` | 统计备份数量 / 最近时间 | 返回 `{ ok, count, lastAt, lastFile, retentionDays }`。 |
| `backupList()` | 列目录 | 返回 `{ ok, files:[{ name, kind, at, bytes }] }`。 |
| `backupRead(name)` | 读指定备份 | 返回 `{ ok, text, error }`。 |
| `info()` | 返回版本、平台、数据目录 | 至少 `{ version, platform:'android', dataDir }`。 |
| `setTimerStatus(status)` | 更新前台服务通知 | 状态变化才调用，避免高频 IPC。 |
| `timerServiceStart(payload)` | 启动前台服务 | 传入 `startedAt / targetMs / taskTitle / kind`。 |
| `timerServiceUpdate(payload)` | 更新通知 | 暂停、继续、切换任务时调用。 |
| `timerServiceStop()` | 停止前台服务 | 完成、放弃、退出时调用。 |

### 5.2 可以缺省或 no-op

| 方法 | Android 处理 |
|---|---|
| `setTrayText` | 不定义。 |
| `setAlwaysOnTop` | 不定义。 |
| `setOpenAtLogin` | 不定义。 |
| `setHotkeys` / `onHotkey` | 不定义。 |
| `onTrayCommand` | 不定义。 |
| `notesMini*` / `pickNoteImage` | 首版不定义。 |
| `weatherFetch` | 不定义，天气模块不装载。 |
| `capturePage` / `savePng` | 首版不定义；后续用 WebView 截图方案单独做。 |
| `revealData` / `revealFile` | 可用系统文件管理器打开应用数据目录；打不开就返回 `{ ok:false }`。 |
| `gpuInfo` / `gpuRestart` / `onGpuState` | 不定义；设置页隐藏 GPU 面板。 |

### 5.3 新增移动端事件

| 方法 | 用途 |
|---|---|
| `onAppState(cb)` | 监听 `active / background`，恢复时补算计时、刷新页面。 |
| `onBackButton(cb)` | Android 返回键：先关闭弹窗，再回上级页面，最后最小化 / 退出确认。 |
| `onTimerServiceEvent(cb)` | 前台服务完成、暂停、通知点击等事件回传。 |

---

## 6. 数据设计

### 6.1 本地存储

建议路径：

```text
<Android app data>/files/tomaplan/store.json
<Android app data>/files/tomaplan/backup/
```

要求：

1. 写入必须“临时文件 + rename”，不能直接覆盖正在写的 `store.json`。
2. 每次覆盖式恢复、导入、清空前，先写 `preoverwrite` 快照。
3. 保留每日备份与手动备份，默认保留 14 天；至少保留最近 7 份。
4. 读取到损坏 JSON 时，复制原文件到 `corrupt-*`，再进入只读保护；不能直接拿空数据覆盖。
5. 所有路径必须限制在应用数据目录内，禁止 `../` 逃逸。
6. 备份文件名包含本地日期与原因，例如 `store-20261206-1015-manual.json`。

### 6.2 Schema 策略

- Android 首版**继续使用 schema 8**，不要另起一套手机 schema。
- 新增字段必须带默认值，并同时通过桌面端 `normalizeData()`。
- 如果确实要升 schema，桌面和 Android 必须同一提交、同一迁移测试，不能一端先升。
- 手机专属设置不要塞进共享 `settings`；单独放 `mobile-prefs.json` 或 `settings.mobile`，避免桌面 normalize 时被清洗。

### 6.3 设备本地数据 vs 同步数据

| 数据 | 是否同步 | 说明 |
|---|---|---|
| 任务 | 是 | 需要 `updatedAt` / `deletedAt`。 |
| 专注记录 | 是 | 追加为主；删除用 tombstone。 |
| 倒数日 | 是 | 需要 `updatedAt` / `deletedAt`。 |
| `settings.timer` | 是 | 专注时长、休息时长等。 |
| 标签 | 是 | 任务分类需要一致。 |
| `settings.ui` | 否 | 上次页面、筛选、花园标签是设备本地状态。 |
| `settings.app` | 否 | 主题、开机自启、GPU、托盘等是设备本地设置。 |
| 模块开关 | 否 | 桌面有桌面模块，手机有手机模块，不能互相覆盖。 |
| 实验白板 / 天气 / 小工具 / 白噪音 | 否 | 不进同步包。 |
| 花园 / 图鉴 | 待定 | 如果手机端也做，再单独设计。 |

### 6.4 手动导出 / 导入

先做最小闭环：

1. 导出完整 `store.json` 到用户选择的位置。
2. 导入时先校验 `sessions` 是数组、`settings` 是对象。
3. 导入默认是“整份恢复”，必须二次确认，并先备份当前数据。
4. 后续跨端同步使用“按记录合并”，不要复用整份恢复逻辑。

### 6.5 WebDAV 同步（第二阶段）

不要整份覆盖。推荐流程：

```text
本地变更 → 标记 updatedAt / deletedAt → 生成 sync.json
        → 下载远端 sync.json
        → 按 id + updatedAt 合并，删除用 deletedAt 胜出
        → 本地先备份
        → 上传合并结果（If-Match ETag）
        → 冲突保留两份，不静默丢数据
```

同步包只包含：

- `schemaVersion`
- `deviceId`
- `generatedAt`
- `tasks`
- `sessions`
- `deadlines`
- `settings.timer`
- `tags`

WebDAV 账号密码存 Android Keystore / 加密偏好，不写进 `store.json`，也不进同步包。只允许 HTTPS。

---

## 7. 后台计时与通知

这是 Android 端最大的不稳定源，不能按桌面思路处理。

### 7.1 时间真源

继续沿用现有 `timer.js` 的思路：

```text
已用时长 = baseMs + (now - startedAt)
```

不要依赖 `setInterval` 的累计次数。JS 定时器在后台会被节流，进程被杀后更不会执行。

### 7.2 前台服务

专注运行时启动 Android 前台服务：

- 常驻通知显示“正在专注 · 任务名 · 剩余时间”。
- 服务只做三件事：保持进程优先级、更新通知、在目标时间发完成通知。
- 暂停、休息、放弃、完成时立即停止服务并释放 WakeLock。
- 不要用前台服务偷偷做定位、网络同步等无关事情。

### 7.3 完成通知

- 优先用前台服务自己触发完成通知。
- 同时用 `AlarmManager` 设置一个兜底提醒；Android 12+ 注意精确闹钟权限。
- 如果精确闹钟权限被拒绝，允许通知延迟，但回到应用时必须根据 `startedAt` 补算，不能把延迟当成用户多专注了。
- 通知点击后打开专注页，不要打开新的空白 Activity。

### 7.4 恢复与对账

应用从后台回到前台时：

1. 读取 `timerState`。
2. 用当前墙钟计算真实已用时长。
3. 如果已经超过目标时间，补一次完成结算。
4. 如果系统时间被手动改动，记录异常并使用 `elapsedRealtime` 做辅助校验。
5. 结算只允许发生一次，沿用现有 `completing` 锁思路。

### 7.5 必须真机验收的场景

| 场景 | 验收标准 |
|---|---|
| 切到后台 5 分钟 | 回来剩余时间正确，没有多算 / 少算。 |
| 锁屏 30 分钟 | 到点有通知；解锁后记录正确。 |
| 从最近任务划掉应用 | 前台服务按设计继续或停止；下次打开能正确对账。 |
| 重启手机 | 不产生幽灵计时；已保存的记录仍在。 |
| 通知权限拒绝 | 应用仍可计时，设置页明确提示“通知已关闭”。 |
| 省电模式 / 厂商省电限制 | 记录实际表现，不承诺所有厂商都能后台存活。 |
| 手动改系统时间 | 不产生负数、不重复结算、不丢记录。 |

---

## 8. 手机 UI 适配

### 8.1 壳层

桌面侧边栏在手机上不可用。建议：

- 底部 5 个主 Tab：专注、任务、倒数日、统计、设置。
- 设置从 footer 提升为 Tab。
- 其他页面若后续加入，放“更多”抽屉，不挤底部栏。
- 顶部只保留当前页标题和必要操作，不做桌面式品牌区。

### 8.2 布局

| 项目 | 要求 |
|---|---|
| 安全区 | 使用 `env(safe-area-inset-top/bottom)`；状态栏和手势条不能压住按钮。 |
| 触控尺寸 | 主要按钮至少 44×44 dp；列表行高不低于 56 dp。 |
| 弹窗 | 手机端用底部抽屉或全宽卡片，不做 560px 居中弹窗。 |
| 表格 / 图表 | 允许横向滚动；不要为了塞进屏幕把字缩到 10px。 |
| 输入框 | 键盘弹出时页面可滚动，保存按钮不被遮住。 |
| 悬停操作 | 编辑 / 删除不能只靠 hover，必须有可见按钮或长按菜单。 |
| 返回键 | 先关弹窗，再退页面，最后才退出应用。 |
| 横屏 | 首版可以锁定竖屏；若支持横屏，必须单独验收专注页和统计图。 |

### 8.3 测试尺寸

至少覆盖：

- 360 × 640（小屏）
- 390 × 844（主流）
- 412 × 915（大屏）
- 平板宽度 768 以上只做“不崩、不横向溢出”，不追求完整体验。

---

## 9. 持续稳定化规则

Android 端不要走“先堆功能、最后修稳定性”的老路。建议把下面几条作为硬规则：

1. **单一共享代码库**：`app/` 只有一份，Android 不复制业务模块。
2. **桌面冻结**：桌面 `2.5.15` 不再加功能；共享层改动必须跑桌面冒烟测试。
3. **每个里程碑可回滚**：每个版本保留 APK、mapping、keystore、版本说明。
4. **数据迁移可回退**：升 schema 前先备份；迁移失败必须能读回旧文件。
5. **后台场景必须真机验**：模拟器通过不算通过，尤其通知、锁屏、划掉进程。
6. **不稳定模块宁可不发**：P1/P2 模块出问题就关掉，不拖累 P0。
7. **同步不静默覆盖**：冲突保留两份，合并前自动备份。
8. **每次发版只改一个主题**：不要把 UI 适配、同步、后台服务混在同一次发布里。

### 9.1 每次提交的门禁

```text
node --check 全量共享 JS
→ 桌面冒烟 12/12
→ Android debug 构建
→ 真机冷启动
→ 核心 5 页逐页打开
→ 计时开始 / 暂停 / 完成
→ 杀进程后重开，数据仍在
```

### 9.2 每个版本的门禁

- 全新安装能启动。
- 覆盖安装能保留数据。
- 从桌面导出 `store.json`，Android 能导入。
- Android 导出，桌面能恢复。
- 后台 30 分钟计时正确。
- 通知权限拒绝时有明确提示。
- 低电量 / 省电模式下不崩溃。
- 无 JS 未捕获异常、无 ANR。

---

## 10. 构建与签名

### 10.1 当前环境缺口

本机检查结果：

| 依赖 | 状态 |
|---|---|
| Node | 已装，`22.23.2` |
| npm | 已装，`10.9.8` |
| Git | 已装，`C:\Program Files\Git\cmd\git.exe`，但未进 PATH |
| Android Studio | 未发现 |
| Android SDK | 未发现 |
| JDK | 未发现 |
| adb | 未发现 |
| Gradle | 未发现 |
| C 盘剩余 | 约 263.3 GB，足够装 SDK |

开工前需要：

1. 安装 Android Studio，并安装 Android SDK、Platform Tools、Build Tools。
2. 接受 SDK licenses。
3. 配好 `ANDROID_HOME` 和 `adb`。
4. 手机开启开发者选项和 USB 调试，能 `adb devices` 看到设备。
5. 如需命令行构建，确认 `java -version` 可用。

这一步可能需要用户手动点安装和授权，AI 不能完全代替。

### 10.2 建议参数

| 项目 | 建议 |
|---|---|
| 包名 | `com.tomaplan.app`，开工前确认唯一；一旦发布不要改。 |
| 应用名 | `TomaPlan` |
| minSdk | 26（Android 8.0）起，覆盖通知渠道；如需更老机型再评估。 |
| targetSdk | 使用当前 Android Studio 稳定版要求，不盲目追预览版。 |
| 方向 | 首版锁竖屏，减少适配面。 |
| 签名 | 自签名 release keystore，不上架不需要 CA。 |
| 产物 | 优先 APK；不上架不需要 AAB。 |

### 10.3 签名管理

- keystore 放在项目外，例如 `C:\Users\divin\TomaPlan-keys\`。
- 至少备份两份，另存密码管理器。
- 不提交 keystore、密码、`local.properties`。
- `versionCode` 每次发版必须递增；`versionName` 跟产品版本走。
- 覆盖安装必须使用同一签名，否则会安装失败或数据丢失。

---

## 11. 里程碑与工期

> 估算前提：有一台 Android 真机，用户能配合安装 APK、点权限、看通知；AI 可以连续推进，但真机验收需要用户参与。

| 阶段 | 内容 | AI 纯开发 | 实际日历 |
|---|---|---|---|
| M0 环境 | Android Studio / SDK / JDK / 真机 / 空 APK | 0.5–1 天 | 1–2 天 |
| M1 壳 | Capacitor 工程、`window.ff` 适配、5 页能打开 | 1–2 天 | 2–4 天 |
| M2 核心 MVP | 专注、任务、倒数日、统计、设置、本地存储 | 2–4 天 | 5–10 天 |
| M3 后台稳定 | 前台服务、通知、锁屏、杀进程恢复 | 2–3 天 | 5–10 天 |
| M4 数据闭环 | 备份、导出 / 导入、桌面 ↔ Android 迁移 | 1–2 天 | 3–5 天 |
| M5 同步 | WebDAV、合并、冲突、删除标记 | 3–5 天 | 1–2 周 |
| M6 发布 | 回归、签名 APK、说明、回滚包 | 1–2 天 | 2–4 天 |

综合：

- **能装、能打开、核心页面能看**：约 1 周。
- **日常可用 MVP**：约 2–3 周。
- **带后台计时、通知、签名 APK**：约 3–5 周。
- **再加 WebDAV 双端同步**：约 5–8 周。
- 花园、图鉴、挑战等重模块再增加 1–2 个月。

由于当前机器还没装 Android 环境，实际起步会比“已装好 Android Studio”多 1–2 天。

---

## 12. 主要风险

| 风险 | 影响 | 应对 |
|---|---|---|
| 厂商后台限制 | 计时被冻结、通知延迟 | 前台服务 + 完成通知 + 回前台对账；不承诺所有机型。 |
| 通知权限被拒 | 到点无提醒 | 首次启动说明用途；设置页显示权限状态；提供应用内提示。 |
| WebView 生命周期差异 | 切后台后 JS 暂停 | 绝对时间计算，不依赖 `setInterval`。 |
| 手机 CSS 适配量大 | 页面能用但难用 | 先做 5 页，逐页验收，不一次性承诺全模块。 |
| 数据迁移出错 | 丢任务 / 丢记录 | 迁移前备份；损坏只读保护；桌面 / Android 双向导入测试。 |
| 同步冲突 | 两端互相覆盖 | 记录级合并、tombstone、ETag、冲突副本。 |
| 分享图 / 花园截图依赖 Electron | 手机端缺能力 | 首版不做；后续用 WebView 截图或 Canvas 重绘。 |
| 签名丢失 | 无法覆盖安装 | keystore 双备份，密码单独保存。 |

---

## 13. 开工顺序

### 第 1 天：只搭环境，不写业务

- [ ] 安装 Android Studio、SDK、Platform Tools。
- [ ] `adb devices` 能看到真机。
- [ ] 从 `v2.5.15-124` 拉出 `android/port` 分支。
- [ ] 打标签 `android-v0.1.0-base`。
- [ ] 建 Capacitor 工程，能打出空壳 debug APK。
- [ ] 空壳 APK 安装到真机，能打开。

### 第 2–3 天：只让页面跑起来

- [ ] `android.js` 实现 `loadStore` / `saveStore` / `info`。
- [ ] `boot.js` 能在 Android 上启动。
- [ ] 只装载 5 个 P0 模块。
- [ ] 页面能打开，不要求好看。
- [ ] 记录首个启动耗时和报错。

### 第 4–7 天：核心可用

- [ ] 专注开始 / 暂停 / 完成。
- [ ] 任务增删改。
- [ ] 倒数日增删改。
- [ ] 统计核心数字。
- [ ] 设置页只保留手机适用项。
- [ ] 本地 `store.json` 能保存、重启不丢。

### 第 8 天以后：再做后台与同步

- [ ] 前台服务。
- [ ] 通知权限。
- [ ] 锁屏 / 杀进程恢复。
- [ ] 备份 / 导出 / 导入。
- [ ] 最后才做 WebDAV。

**不要在第 1 周就做同步。** 本地数据都不稳时，同步只会把问题放大。

---

## 14. 待用户拍板

以下事项不影响写代码，但会影响最终形态，开工前最好确认：

| 事项 | 选项 |
|---|---|
| 手机端是否要小森林 / 图鉴 | 首版不做 / 首版只读图鉴 / 首版完整做 |
| 手机端是否要日历和便签 | 首版做 / P1 做 / 不做 |
| 同步方式 | 先手动 / WebDAV / OneDrive |
| 最低 Android 版本 | Android 8 / Android 10 / 只考虑自己的手机 |
| 包名 | `com.tomaplan.app` 或其他 |
| 是否上架应用商店 | 不上架，只自己安装 / 以后再说 |

---

## 15. 接手阅读顺序

新会话接手 Android 移植时，按这个顺序读：

1. `PROJECT_STATUS.md`：确认桌面当前状态，不要碰 `-124` 交付包。
2. 本文：确认范围、边界和稳定化规则。
3. `app/core/boot.js`：看模块装载和平台调用。
4. `app/core/storage.js`、`app/core/store.js`：看数据读写和只读保护。
5. `app/core/timer.js`：看计时真源、暂停、恢复和完成锁。
6. `preload.js`：看桌面 `window.ff` 契约。
7. `main.js`：只看 IPC 和存档路径，不要把 Electron 逻辑搬进 Android。

**交接底线：**

- 不修改 `dist\TomaPlan-win32-x64-20261206-124`。
- 不删除 `dist\TomaPlan-2.5.15-win32-x64-20261206-124.zip`。
- 不在未跑桌面冒烟的情况下改共享 `app/`。
- 不把 `store.json` 直接放进网盘做双端同时写。
- 不在 P0 未稳定前启动 WebDAV 同步。
