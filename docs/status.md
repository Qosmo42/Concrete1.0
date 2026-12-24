# TomaPlan · 项目现状

> 一页纸的现状卡：现在是什么版本、怎么跑、有几个页面、数据长什么样、还差什么。
> 版本历史见 [CHANGELOG.md](../CHANGELOG.md)，设计取舍与踩坑见 [开发日志.md](../开发日志.md)，历次自审见 [audits.md](audits.md)。
> 本文只写「此刻成立」的事实，以磁盘上的代码为准。

- 产品名：**TomaPlan**（数据目录仍沿用 `YanTuTomato`，避免旧存档漂移）
- 当前版本：**2.5.53**，正式包 `dist\TomaPlan-2.5.53-win32-x64-20261221-162.zip`，标签 `v2.5.53-162`
- 工程目录：`C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2`
- 技术栈：Electron 41 + 原生 ES Module，无框架、无打包器、运行期零第三方依赖

## 怎么跑

```powershell
npm start                              # 开发态（也可双击 启动TomaPlan.bat）
.\build-app.ps1 -Shortcut -Zip         # 打包到 dist\TomaPlan-win32-x64-<时间戳>，建桌面快捷方式并打 zip
.\release.ps1                          # 发版：打包 → 打标签 → 推送 → 建 Release → 上传 zip
.\qa\run-smoke.ps1                     # 全量冒烟（18 项，约 4 分钟）
```

打包脚本会把 `dist` 收敛成「最近 2 个目录 + 4 个 zip」；安装包体积约 204 MB，超过 git 单文件上限，只走 Releases，不进提交。

## 13 个页面

| id | 标题 | 可关闭 | 一句话 |
|---|---|---|---|
| `pomodoro` | 专注 | 否 | 圆环计时，正计时 / 倒计时，任务绑定，每 15 秒静默补存，切任务按切换点拆段 |
| `tasks` | 任务 | 是 | 当天清单 + 标签筛选 + 预计番茄进度 + 重复任务模板 + 已完成按月归档 |
| `stats` | 统计 | 是 | 四卡、柱状、热力图、环图、时段分布、专注月历，底部接阶段回顾 |
| `calendar` | 日历 | 是 | 日 / 周视图、可缩放时间轴、专注块与待办同屏、便签、倒数日 |
| `ddl` | 倒数日 | 是 | DDL 倒计时，支持每年重复与多天范围日 |
| `forest` | 花园 | 是 | 四座花园（花草园 ×2、树木园 ×2，同类共享仓库额度）、种植、浇水、生长阶段 |
| `catalog` | 图鉴 | 是 | 186 种植物，按季节分页，未发现只显示剪影 |
| `toolkit` | 小工具 | 是 | 随机数、骰子、答案之书、78 张塔罗，随机走 `crypto.getRandomValues` |
| `weather` | 天气 | 是 | 当日与未来 7 天，唯一的联网页面，结果不写进记录 |
| `notes` | 便签 | 是 | 置顶 / 搜索 / 两列便签墙，Markdown + 本地图片，`Ctrl+Alt+N` 开关小窗 |
| `whiteboard` | 白板 | 是 | 自由画布、分组、四端口连线、KaTeX 公式，交互对齐 Obsidian Canvas |
| `noise` | 白噪音·Lofi | 是 | 三页内嵌在线页面，独立 `persist:noise` 分区存站点偏好 |
| `settings` | 设置 | 否 | 模块开关与排序、主题、界面语言、标签、备份恢复、关于 |

模块都走同一个注册表：新增页面 = 建 `app/modules/<id>/` + 在 `app/core/boot.js` 的 `MODULE_LOADERS` 加一行，不动内核。

## 数据契约要点

| 项 | 值 |
|---|---|
| schema 版本 | `SCHEMA_VERSION = 8` |
| 主数据 | `%APPDATA%\YanTuTomato\data\store.json`（单文件 JSON） |
| 写入 | 原子写（`.tmp` → rename），失败重试 3 次 |
| 备份 | 每日一份保留 14 天，另有手动备份与升级前快照；设置页最多列 30 条，恢复前再自动备份一次 |
| 统计口径 | 不落地任何冗余字段，全部从 `sessions` 现算（`core/selectors.js`）；任务累计时长同理 |
| 植物数据 | `app/data/plants.js` 共 186 种（春 35 / 夏 26 / 秋 24 / 冬 36 / 特殊 65） |
| 双语文案 | UI 词条在 `app/i18n/`，长文案按中文原句做键；切回中文逐处还原，不留残句 |

## 验收口径

`.\qa\run-smoke.ps1` 目前 18 项、约 4 分钟：数据目录隔离、模块注册、导航分组、页面生命周期、导航红黄点、热力图渐变、统计页信息架构、日历倒数日、专注主流程、植物生长、新手引导、统计合并、植物简介一致性、四园与溪畔花圃、数据层英文词条、中英往返还原、弹层英文覆盖、13 页面挂载。

跑测试时存档指向 `qa/test-data`，跑前跑后都校验真实存档指纹没被动过。专项脚本按改动范围单独跑，清单见 `qa/manifest.json`。

## 已知限制

| 项 | 现状 |
|---|---|
| 安装包 | 只有免安装目录 + zip，没有 NSIS 安装器，也没有自动更新 |
| 平台 | 只打 Windows 包（`build-app.ps1` 依赖 PowerShell 与 Windows 路径），代码本身没有强平台绑定 |
| 英文界面 | 不渲染农历、节气与传统节日；更新日志按约定只提供中文 |
| 用户手点验收 | 自动化只能证明逻辑对不对，多屏 / 高 DPI / 打包版全屏仍未人工逐个点过 |
| 关闭窗口 | 默认收进托盘，退出走托盘右键菜单——这是「看起来没启动」的常见原因 |

## 下一步候选

1. 真人在多屏与高 DPI 下点一遍打包版（全屏、便签小窗、分享图保存）
2. 加安装器（NSIS）与更新提示，目前只能手动换目录
3. 英文界面补农历 / 节气（需要先有一份可靠的英文短名表）
4. 统计报告导出成 PDF / 长图，现在只能存分享图

## 调试速查

| 变量 | 作用 |
|---|---|
| `FF_LOG` | 日志文件路径（渲染层 console + 主进程事件） |
| `FF_EVAL` | 在渲染层执行脚本文件并退出，数据自动隔离到 `qa/test-data` |
| `FF_CAPTURE` + `FF_SHOTS` | 逐页离屏截图（窗口不弹出、不抢焦点） |
| `FF_SHOT_DELAY` / `FF_SHOT_DELAY2` | 切页后 / 执行 `FF_SHOT_JS` 后再等 N 毫秒 |
| `FF_PNG_OUT` | 分享图保存跳过系统对话框，直接写指定路径 |

```powershell
$p = "C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2"
$env:FF_LOG = "$p\qa\eval.log"; $env:FF_EVAL = "$p\qa\test-renderer.js"
Start-Process -FilePath "$p\node_modules\electron\dist\electron.exe" -ArgumentList '.' -WorkingDirectory $p -PassThru
```

注意：不要用 `& electron.exe .` 前台调用，会挂起；一律 `Start-Process` 加日志重定向。

## 归档去哪了

- 逐轮 `审计报告-*.md`（30 余份）：原文在本机 `backup/audits/`，仓库里只留 [audits.md](audits.md) 履历表
- 278 KB 的旧状态卡（本项目文件的上一代）：本机 `backup/PROJECT_STATUS.md`
- 安卓可移植性调研与交接稿：仓库内 [docs/android/](android/)
