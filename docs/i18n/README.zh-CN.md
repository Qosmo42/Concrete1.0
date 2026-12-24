<div align="center">

<img src="../../icons/icon128.png" width="96" alt="Click Recorder">

# Click Recorder: Auto Clicker

录制你在浏览器中的操作并回放：点击、输入、菜单、弹窗和页面跳转，保留你的节奏。免费、开源、注重隐私。

[English](../../README.md) · [العربية](README.ar.md) · **简体中文** · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt-BR.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [हिन्दी](README.hi.md) · [বাংলা](README.bn.md) · [Bahasa Indonesia](README.id.md) · [Türkçe](README.tr.md) · [Italiano](README.it.md) · [Tiếng Việt](README.vi.md) · [Polski](README.pl.md) · [Українська](README.uk.md) · [Nederlands](README.nl.md) · [فارسی](README.fa.md) · [اردو](README.ur.md) · [ไทย](README.th.md) · [Kiswahili](README.sw.md)

</div>

<div dir="ltr">

> 这是翻译版本。[英文 README](../../README.md) 包含全部细节。

<img src="../hero.png" alt="Click Recorder" width="100%">

## 功能

- 录制单击、双击、右键、输入、下拉选择和页面跳转，并保留真实的时间间隔。
- 会等待菜单和对话框出现，并按文字查找按钮，即使页面发生变化也能工作。
- 页面刷新或跳转到其他网站后，录制和回放都会继续。
- 页面上的状态栏带有停止按钮，也可以使用快捷键 `Alt+Shift+R` 和 `Alt+Shift+P`。
- 循环（指定次数或无限）、速度、固定间隔、随机“拟人”时间、倒计时、时间限制。
- 步骤编辑器、命名的配置文件，以及 .json 文件导入 / 导出。
- **Beta** · 任何 AI 都能为你编写录制脚本，MCP 服务器还能让 AI 应用直接生成文件。
- 隐私：无需账号、无追踪、不发送任何网络请求，从不记录密码。
- 可在侧边栏中打开，并能在后台标签页和最小化的窗口中继续回放。

## 安装

1. 从[最新版本](https://github.com/nourddinak/auto-clicker-extension/releases/latest)下载 .zip 并解压。
2. 打开 `chrome://extensions`，开启“开发者模式”。
3. 点击“加载已解压的扩展程序”，选择解压后的文件夹。
4. 刷新你要使用它的标签页。

## 使用方法

1. 点击 **● Record**（或按 `Alt+Shift+R`），然后完成你的操作。
2. 点击页面底部状态栏上的 **■ Stop recording**。
3. 点击 **▶ Play**（或按 `Alt+Shift+P`）。随时可用 **■ Stop** 或 Esc 停止。
4. 在 **Profiles** 中保存以便以后使用。

## 让 AI 编写录制 (beta)

弹窗 → **AI** → **Copy AI instructions**，粘贴给任意 AI 并描述任务。把它的回答保存为 .json 文件，然后在 **Profiles** 中导入。开发者也可以连接 MCP 服务器：见[英文 README](../../README.md#-let-an-ai-write-a-recording-beta)。

## 隐私

唯一的权限是 `storage`。任何数据都不会离开你的浏览器。

## 许可证

MIT © 2026 [nourddinak](https://github.com/nourddinak)

</div>
