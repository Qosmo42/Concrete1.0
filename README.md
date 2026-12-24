# TomaPlan

**简体中文** | [English](README.en.md)

> 一款把「专注计时」和「养成一座花园」放在一起的桌面番茄钟。纯 Electron + 原生 JS，没有前端框架，双语文案，深浅色主题。

专注攒下的时间会变成花园里的植物：计时完成就能收获、种下、浇水，看着它一格格长起来。除此之外还有任务清单、日历时间轴、统计热力图、塔罗抽牌、挑战赛季等一整套模块，全部离线跑，数据只存本机。

![专注页](docs/screenshots/readme-pomodoro.png)

## 下载

免安装的 Windows 压缩包在 [Releases](https://github.com/divingmiao/TomaPlan/releases) 里，解压后双击 `TomaPlan.exe` 即可运行；最新版本见 [v2.5.54-163](https://github.com/divingmiao/TomaPlan/releases/tag/v2.5.54-163)。

## 功能

| 模块 | 功能 |
|---|---|
| 番茄钟 | 正计时 / 倒计时两种专注方式，专注模式全屏沉浸（四套背景可选），支持循环轮次、暂停计时、结束提示音 |
| 任务清单 | 当天任务列表，未完成自动归档到「未完成」，已完成按月归档；每行可以直接进入专注 |
| 日历 | 日 / 周视图 + 时间轴缩放，专注记录与待办同屏，倒数日与便签 |
| 花园 | 四座花园（花草园 ×2、树木园 ×2，同类花园共享同一个仓库额度），植株、浇水、生长阶段、图鉴 |
| 统计 | 专注热力图（0h→0%、8h→99% 线性梯度）、趋势、时段分布、周报与阶段回顾 |
| 挑战 | 赛季段位、每日礼物、14 类挑战与仙子花，进度与奖励都在本地结算 |
| 小工具 | 塔罗抽牌（78 张全牌义）、计数器、等待闹钟、便签 |
| 白板 | 自由画布、分组、连线，交互对齐 Obsidian 的操作习惯 |
| 噪音 | 白噪音 / 环境音播放，独立于系统音量 |
| 天气 | 当日天气与温度，纯展示，不写进记录 |

界面全量中英双语（设置页可即时切换，不重启），侧边栏可切深浅色。

![任务页](docs/screenshots/readme-tasks.png)

![花园页](docs/screenshots/readme-forest.png)

## 技术栈

| 项 | 说明 |
|---|---|
| 运行时 | Electron 41（`main.js` 主进程 + `app/` 渲染层） |
| 前端 | 原生 ES Module，无框架、无打包器；模块注册表 `app/core/registry.js` 管理 13 个页面 |
| 样式 | 手写 CSS，深浅色靠 CSS 变量切换 |
| 数据 | 单文件 JSON 存档，落在 `%APPDATA%\YanTuTomato\data\store.json`，原子写入 + 自动备份 |
| 依赖 | 运行期零第三方库；`katex` 以 vendor 形式内置，仅用于公式渲染 |
| i18n | 自建词条表 + 原文台账（`app/core/i18n.js`），切回中文逐处还原 |

## 目录结构

```
main.js               Electron 主进程：窗口、托盘、快捷键、IPC、存档读写
app/
  core/               注册表、状态仓库、i18n、时间、引导、主题等基础设施
  modules/            13 个页面模块（pomodoro / tasks / calendar / forest / stats ...）
  data/               植物、塔罗、挑战、语料库、更新日志等纯数据
  i18n/               中英词条（UI / 模块 / 页面 / 数据层长文案）
  assets/             图标、花园与专注背景图
build-app.ps1         打包脚本（复制 Electron 运行时 + 写入 exe 图标版本 + 打 zip）
qa/                   自动化验收脚本与清单（run-smoke / run-eval / 截图工具）
docs/                 README 截图、项目现状（status.md）、审计履历（audits.md）、安卓调研（android/）
```

## 本地运行与打包

```powershell
npm install          # 只装 electron 这一个 devDependency
npm start            # 开发态启动
npm run dev          # 带 --dev 启动（打开开发者工具）
npm run dist         # 打包成 dist\TomaPlan-win32-x64-<时间戳>，含 zip 与桌面快捷方式
```

打包脚本会自动清理 `dist`：只留最近 2 个安装目录与 4 个压缩包。

## 自动化验收

```powershell
.\qa\run-smoke.ps1                                             # 全量冒烟（18 项，约 3.5 分钟）
.\qa\run-eval.ps1 -Script r90-focus-check.js -TimeoutSec 120    # 单项
.\qa\shot.ps1 -Out qa\out\x.png -Shots stats -Delay 900         # 指定页面截图
```

冒烟覆盖数据目录隔离、页面生命周期、专注主流程、植物生长、热力图梯度、日历时间轴、统计信息架构、中英往返还原、数据层词条完整性等 18 项。运行时存档指向 `qa/test-data`，跑前跑后都会校验真实存档指纹没被动过。

开发过程中做过多轮自审，每轮发现的缺陷与结论整理在 [docs/audits.md](docs/audits.md)。

![统计页](docs/screenshots/readme-stats.png)

## 数据与隐私

- 全部数据存本机 `%APPDATA%\YanTuTomato\`，没有账号、没有云同步、没有埋点。
- 只有天气页会发起一次网络请求获取当日天气，结果不写入记录。
- 备份：设置页可手动导出 / 导入存档，并保留最近若干份自动备份。

## 已知边界

- 只做了 Windows 打包（`build-app.ps1` 依赖 PowerShell 与 Windows 路径），代码本身没有强平台绑定。
- 英文界面下不渲染农历、节气与传统节日；更新日志按约定只提供中文。

## 协议

[MIT](LICENSE) © 2026 divingmiao

## 第三方

- [Electron](https://www.electronjs.org/)（MIT）
- [KaTeX](https://katex.org/)（MIT，以 vendor 形式内置）
- [rcedit](https://github.com/electron/rcedit)（MIT，仅打包时写入 exe 图标与版本信息，不进成品）

更新记录见 [CHANGELOG.md](CHANGELOG.md)，项目现状见 [docs/status.md](docs/status.md)，历次自审见 [docs/audits.md](docs/audits.md)，开发过程中的取舍与踩坑见 [开发日志.md](开发日志.md)。
