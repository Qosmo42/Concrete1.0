<p align="center"><img src="res/glancebar-mark.svg" width="144" alt="余光"></p>

# 余光 · GlanceBar

在 Windows 任务栏上查看 Gemini、GPT、Claude 的剩余额度和无线设备电量。悬停看各周期的余量，双击额度环打开对应客户端或用量页面。

**1.0.3 · Windows x64 · 简体中文 / English · GPL-3.0-or-later**

![额度环与音频设备图标示例](docs/glancebar/icons.png)

从左到右依次为 Gemini、GPT、Claude、入耳式耳机、耳夹式耳机和桌面音响。上图为放大示例。

## 安装

1. [公开稳定版 1.0.3（Windows x64）](https://github.com/sunday1516/GlanceBar/releases/download/v1.0.3/GlanceBar-1.0.3-Setup-x64.exe) 安装后自动启动。也可从 Releases 下载免安装 ZIP。程序未进行数字签名。
2. 使用免安装版时，退出正在运行的 BatteryHub、BatteryHub AI 或旧版独立额度栏，运行 `GlanceBar.exe`。程序与 BatteryHub 共用部分设备设置、历史和当前用户启动项。
3. 右键打开「AI 额度环」切换平台，在设备子菜单中调整图标、提醒和排列。需要自动运行时勾选「开机启动」。

## 读懂任务栏

| 圆环 | 额度来源 | 读取间隔 |
| --- | --- | --- |
| 红紫蓝 · Gemini | 本机 Antigravity 的 Gemini 模型组 | 90 秒 |
| 白色 · GPT | Codex 桌面客户端账号接口与本地会话记录 | 约 60 秒查账号，20 秒查本地记录 |
| 橙色 · Claude | Claude Code 状态栏写入的本地缓存，需先配置 | 5 秒 |

默认显示 Gemini 和 GPT。短弧和长弧分别表示短周期和每周的剩余量。仅提供一个周期时使用整环。小黄点代表缓存可能过时，无读数时显示虚线。实际更新取决于客户端提供的数据。

设备电量默认每分钟刷新，可独立调整。每台设备可设置低电量提醒，并可查看近 24 小时、7 天及 30 天的电量变化。

- [完整功能与 Claude Code 接入方法](余光功能介绍.md)
- [隐私说明与诊断数据](PRIVACY.md)
- [使用与构建说明](README-AI.md)

## 从源码构建

在 Windows x64 上安装 Python 3 和 MinGW-w64，将 `g++`、`windres` 加入 PATH。在仓库根目录运行以下命令。

```powershell
python build-ai.py
```

输出为 `dist/GlanceBar.exe`。发布构建使用 GCC 16.2.0。仓库已包含编译需要的图标资源。仅在更换图标时需要 Node.js 和 sharp，在安装 sharp 0.35.5 后运行 `node res/render-icons.cjs`，随后重新构建即可。

## 来源与许可

余光是基于 [BatteryHub v1.1.0](https://github.com/krisgfx9/Wireless-Device-Battery-Monitor/tree/v1.1.0) 的非官方衍生项目。2026-12-20 修改了主程序、任务栏、设备图标、语言资源和构建流程，加入 AI 额度读取，移除了上游的在线反馈与自动更新。上游原有代码与资源的权利归相应权利人所有。

本项目依照 [GNU GPL 第 3 版或更新版本](LICENSE) 发布，不提供担保。感谢 krisgfx9、BatteryHub 贡献者和[设备协议研究者](CREDITS.md)。随附的 nlohmann/json 3.12.0 使用 [MIT 许可证](vendor/LICENSE.MIT)。1.0.3 配套源码为同一发行页面的 `GlanceBar-1.0.3-source.zip`。


## 1.0.2 更新与问题反馈（2026-12-21）

右键选择「检查更新」可查看 GitHub 最新正式版、更新说明及下载入口。「立即刷新」同时查询电量与已启用的额度。在「AI 额度环」中可取消「显示额度缓存小黄点」。悬停可查看 Codex 额度数据时间。

聊天模式下，余光也会通过已安装的 Windows Codex 桌面客户端查询账号限额。只反映服务端返回的 Codex 额度，不推算其他聊天模型的用量。支持 Win10 浅色主题的全高亮色悬停效果。

右键选择「导出运行信息清单（ZIP）…」并选择新文件名。压缩包只含 runtime.json，包含软件和系统版本、任务栏尺寸与显示设置、设备类型及连接状态、额度周期与检测结果。不包含设备名、硬件标识、截图、路径、具体电量或额度、聊天内容、账号或令牌。不会自动上传。分享前请先检查文件内容，并附上复现步骤。


## 1.0.3

新增迈从 V9 PRO 初代耳机 2.4 GHz 接收器（291D:385D）电量读取。连接耳机并唤醒后，右键选择「立即刷新」。V9 Pro 2 继续使用原有协议。初代已通过三组实测报文回放，尚未完成真机验证。
