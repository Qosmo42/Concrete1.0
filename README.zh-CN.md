![ReTeX Workshop — 在 VS Code 中编写 LaTeX](assets/poster.jpg)

<img src="assets/logo.png" align="right" width="72" height="72" alt="ReTeX Workshop 图标">

[English](README.md) · **简体中文** · [下载 VSIX](https://github.com/lartpang/vscode-retex-workshop/releases/latest)

**ReTeX Workshop** 让你在 VS Code 里编写 LaTeX，随时切换 [ReTeX](https://gitlab.com/severin-lemaignan/retex) 和原生 TeX Live 引擎，在源码旁预览 PDF。

> **欢迎试用。** 插件还在早期迭代，ReTeX 引擎本身也在快速更新。使用中可能遇到 Bug，不同引擎的排版也可能有差异。欢迎在 [GitHub Issues](https://github.com/lartpang/vscode-retex-workshop/issues) 反馈问题或提出建议。

## 功能

- 保存时自动编译，ReTeX Auto 模式还可开启增量监听。
- 补全文献引用、跳转到定义，用 `xr` 或 `xr-hyper` 让[正文与附录相互引用](examples/cross-reference)。
- 用 SyncTeX 在源码与 PDF 之间双向定位，用 `latexindent` 格式化文档或选区，用 ReTeX 导出 HTML。

## 安装与编译

使用 **VS Code 桌面版 1.100.0 及以上版本**。Windows、macOS 和 Linux 的不同处理器架构共用一个[通用安装包](https://github.com/lartpang/vscode-retex-workshop/releases/latest/download/retex-workshop.vsix)。在命令面板运行 **Extensions: Install from VSIX…**，选择 `retex-workshop.vsix`。插件市场标识为 `lartpang.retex-workshop`。

请按系统安装 ReTeX 或原生 TeX Live 工具，选择引擎后运行 **ReTeX: Check Installation**。Windows 下请选择工具的 `.exe` 文件。插件需要运行本地程序，请在可信工作区中使用。

### 便携使用 ReTeX

1. 在 [ReTeX 发布页](https://gitlab.com/severin-lemaignan/retex/-/releases)选择适合当前平台的版本，解压后将可执行文件放在自己选定的目录。
2. 打开可信项目，运行 **ReTeX: Select Executable**，选中 `retex` 以设置 `retex.executable`，再运行 **ReTeX: Check Installation**。无需自行编译或修改 `PATH`。

ReTeX 可以复用本机 TeX Live 的宏包和字体。**插件默认以离线模式运行 ReTeX。** 如果没有安装 TeX Live，可将兼容的[宏包归档](https://severin-lemaignan.gitlab.io/retex/retex-manual-3.html#subsection.2.6)（`retex-NAME-YEAR.tar.xz`）放在 `retex` 所在目录，或在 VS Code **用户设置**中关闭 `retex.offline`，允许引擎按需下载缺失的宏包。

已安装 Rust 的用户也可以运行 `cargo install retex`。其他平台请参阅[官方安装指南](https://severin-lemaignan.gitlab.io/retex/retex-manual-3.html#section.2)。

### macOS 首次启动

版本检查超时或进程被系统终止时，插件会检查文件的下载隔离标记。仅凭这个标记无法确定 Gatekeeper 是否拦截了 ReTeX，插件也不会移除标记。

1. 如果 macOS 提示无法验证开发者，请先确认文件来自官方发布页且未经修改。如果系统提示存在恶意软件或文件已损坏，请停止运行，重新获取可信版本。
2. 确认文件可信后，点击 **Open Privacy & Security**，或在运行 ReTeX 的 Mac 上打开**系统设置 → 隐私与安全性**，查找 `retex` 对应的 **“仍要打开”**。详细步骤见 [Apple 官方指南](https://support.apple.com/zh-cn/102445)。
3. 回到 VS Code 点击 **Retry**。**Select Executable** 只在验证成功后保存路径。如果已关闭通知，请重新运行 **ReTeX: Select Executable**。

## 从写作到投稿

在工作区打开 `.tex` 文件，点击**状态栏的引擎名称**依次切换模式，或运行 **ReTeX: Select Engine** 直接选择七种模式中的任意一种。VS Code 会为当前项目记住选择。切换时会停止正在进行的编译和监听，点击 **▶** 或按 **Ctrl+Alt+B**（macOS 为 **⌘⌥B**）即可重新编译。

如果期刊要求使用 pdfLaTeX，日常写作可用 **ReTeX · Auto**，预览模板时切到 **ReTeX · pdfLaTeX**，投稿前再用 **Native · pdfLaTeX** 生成最终 PDF。**兼容模式下的数学公式间距、换行和分页都可能有差异。** 请用期刊指定的引擎编译并检查最终版。

| 使用场景 | 状态栏显示 | `retex.engine` |
| --- | --- | --- |
| 日常写作，自动选择引擎，可开启 **ReTeX: Watch** 增量监听 | ReTeX · Auto | `auto` |
| 预览 pdfLaTeX 模板（实验性兼容模式） | ReTeX · pdfLaTeX | `pdflatex` |
| 预览 LuaLaTeX 模板 | ReTeX · LuaLaTeX | `lualatex` |
| 生成期刊要求的 pdfLaTeX 投稿稿件 | Native · pdfLaTeX | `native-pdflatex` |
| 模板指定 XeLaTeX 时直接使用 | Native · XeLaTeX | `native-xelatex` |
| 用原生 LuaLaTeX 复核模板排版 | Native · LuaLaTeX | `native-lualatex` |
| 沿用已授权的项目 `latexmkrc` 中的 `$pdf_mode`，默认使用 pdfLaTeX | Native · latexmk | `native-latexmk` |

原生模式只需安装包含 `latexmk` 和所选引擎的 [TeX Live](https://tug.org/texlive/)，无需安装 ReTeX。

按 **Ctrl+Alt+V** 打开 PDF 预览，按 **Ctrl+Alt+J** 定位当前行（macOS 分别为 **⌘⌥V** 和 **⌘⌥J**）。双击 PDF 正文返回源码。

### 缩短保存后的等待

默认在最后一次保存后等待 100 毫秒再构建。之前手动设置过 `retex.buildDelay` 的项目仍沿用原值。若频繁保存会触发过多构建，可调高这个值。

在 **ReTeX · Auto** 模式下，点击编辑器标题栏的眼睛图标或运行 **ReTeX: Watch**。状态栏显示 **Watching** 时，引擎会持续监听依赖变化。再次运行 Watch 会复用同一项目的监听进程。点击停止按钮即可退出。将 `retex.watchOnBuild` 设为 `true` 可让手动构建启动监听。涉及多份主文档的联合构建继续由保存事件触发。

### 补全命令、宏包和预览公式

- 输入 `\fr`，选择 `\frac`，用 Tab 从分子跳到分母。补全可识别主文件、`\input`、`\include` 和本地宏包中的命令。打开文件的未保存修改也能使用。
- 在 `\usepackage{amsmath, gra}` 的逗号后补全 `graphicx`，也支持带选项的 `\RequirePackage`。候选来自内置目录，不检查本机安装情况。命令旁会标出来源，选择后不会自动引入或安装宏包。
- 输入 `\alpha` 时，候选中会显示 α。将鼠标悬停在 `$\alpha + \frac{x}{2}$`、独立公式或 `align` 环境上，可查看本地 MathJax 预览。支持简单的 `\newcommand`、`\renewcommand`、`\providecommand`、`\DeclareRobustCommand`、`\def` 和 `\DeclareMathOperator`。预览只做有限的文本展开，不执行导言区。遇到不支持的宏、递归或超过 2,048 个 UTF-16 单元的公式时会跳过。实际排版以编译出的 PDF 为准。

跨文件识别只跟随工作区内以明文给出的依赖路径，相对路径从主文件目录解析。模板有多个主文件时，可在章节开头写入 `% !TeX root = ../main.tex`。

可分别关闭 `retex.completions` 和 `retex.mathPreview`。文献和标签补全仍使用 `retex.symbols` 及编译索引。命令和宏包最多显示 240 项，标签和文献最多显示 200 项，继续输入前缀即可缩小范围。

### 阅读长论文

- 点击左上角的 **Document outline**，从 PDF 书签跳到章节。窄分栏中，选择章节后目录自动收起。
- 在预览区按 **/** 或点击放大镜，输入要查找的文字。用 **Enter** 和 **Shift+Enter** 切换高亮结果，按 **Esc** 关闭。查找忽略大小写和空白，需要 PDF 有可提取的文字。
- 点击文内引用后，用工具栏的前进、后退按钮返回，或在输入框外按 **Alt+← / Alt+→**（macOS 用 **Option**）。阅读正文可选 **Fit width**，检查整页版式可选 **Fit page**。
- 重新编译时尽量保持页码和页内位置。主动使用 SyncTeX 时优先跳到指定位置。重新分页后，同一段文字可能移到其他页。

参阅[v0.5.5 与 LaTeX Workshop 的功能取舍及 120 页 PDF 实测](COMPARISON.zh-CN.md)，了解两者在编译、编辑、预览和导出上的区别。

> **对比排版时，请在重新编译前另存第一份 PDF。** 各模式的辅助文件分开保存，最终 PDF 共用同一路径。主文件为 `main.tex` 时默认输出到 `build/retex/main/main.pdf`。

## 配置

运行 **ReTeX: Settings** 配置工具路径。在 `.vscode/settings.json` 中加入以下配置，即可让状态栏仅按上述 pdfLaTeX 投稿流程切换三种模式，并将 `latexindent` 设为默认格式化工具。

```json
{
  "retex.engine": "auto",
  "retex.engineCycle": ["auto", "pdflatex", "native-pdflatex"],
  "[latex]": { "editor.defaultFormatter": "lartpang.retex-workshop" }
}
```

`retex.engineCycle` 至少要包含两种不同模式，否则状态栏会循环切换全部七种模式。**ReTeX: Select Engine** 始终列出全部模式。

项目中的 `latexmkrc` 可执行 Perl 代码，请仅在信任其内容时授权。导出网页时，运行 **ReTeX: HTML Presets**，可选择单页、按章或按节导出。

[查看全部设置与命令（英文）](SETTINGS.md)

## 隐私

插件在本地调用工具，没有内置遥测。外部工具和已授权脚本可以自行访问文件或网络。日志、SyncTeX 文件和导出结果可能包含源文档内容及本机路径，分享前请先检查。
