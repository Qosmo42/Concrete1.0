<p align="center"><img src="docs/art/cover.svg" alt="DocxFoundry — editable Word documents and layout review" width="100%"></p>

<p align="center">
  <a href="README.md"><b>English</b></a>　·　<a href="README.zh-CN.md"><b>简体中文</b></a>
</p>

<p align="center">
  <a href="https://github.com/Xalzeroph/DocxFoundry/actions/workflows/ci.yml"><img alt="Build and verify" src="https://github.com/Xalzeroph/DocxFoundry/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="pyproject.toml"><img alt="Python 3.12 to 3.14" src="https://img.shields.io/badge/Python-3.12%E2%80%933.14-285981?logo=python&amp;logoColor=white"></a>
  <a href="uv.lock"><img alt="uv lock" src="https://img.shields.io/badge/uv-locked-513d77?logo=uv&amp;logoColor=white"></a>
  <a href="docs/agents.md"><img alt="MCP stdio" src="https://img.shields.io/badge/MCP-stdio-096b66?logo=modelcontextprotocol&amp;logoColor=white"></a>
  <a href="docs/conversion.md"><img alt="LaTeX" src="https://img.shields.io/badge/LaTeX-XeTeX-205451?logo=latex&amp;logoColor=white"></a>
</p>

<p align="center"><strong>把规范写进可编辑的 Word 文档，再到导出的页面上逐项核对。</strong></p>

<p align="center"><a href="docs/zh.md">桌面操作</a> · <a href="docs/conversion.md">格式转换</a> · <a href="docs/agents.md">Agent 接入</a> · <a href="examples/sampling.pdf">排版样张</a></p>

## <img src="docs/art/book.svg" width="22" alt=""> 从 Markdown 写到 Word 成稿

在一个窗口里写正文、预览公式、检查表格，按 **Ctrl+K** 跳到章节。交付时可选择 XeLaTeX 重排，或套用打印规范生成 Word、PDF 和逐页报告。

[![Studio 中文界面，含章节、Markdown、公式与导出设置](docs/studio-zh.jpg)](docs/studio.md)

**免前端编译安装**　从[构建记录](https://github.com/Xalzeroph/DocxFoundry/actions/workflows/ci.yml)的成功任务下载 `docxfoundry-studio`，解压后在该目录运行以下命令。需要 [uv](https://docs.astral.sh/uv/)，不需要 Node.js。

~~~sh
uv tool install --python 3.12 "./docxfoundry-0.6.0-py3-none-any.whl[agent,desktop]"
docxfoundry studio
~~~

使用源码时先安装 [uv](https://docs.astral.sh/uv/) 和 Node.js。在 Windows 上双击 [start.cmd](start.cmd) 打开 Tauri 原生窗口。浏览器版在仓库目录运行以下命令。

~~~sh
npm ci --prefix studio
npm run build --prefix studio
uv run --locked docxfoundry studio
~~~

在 Windows 上解压构建产物后，双击其中的 `install.cmd` 可安装并打开 Studio。

[文档工作流](docs/workflows.md) · [工作台使用方法](docs/studio.md) · [双语样稿](examples/sampling.md) · [转换引擎](docs/conversion.md)

## <img src="docs/art/page.svg" width="22" alt=""> 为什么两页看起来没有对齐

一份实验报告的每一节都设了 10 mm 装订线，偶数页的正文却比奇数页向左偏了 10 mm。修好装订线后，又有 15 页出现了错误的页眉。DocxFoundry 分别读取 Word 设置和最终 PDF 坐标，把偏差标到具体页面。

下面的公开样稿把偏移缩小到 5 mm。第 2 页正文从 20 mm 移到规范要求的 25 mm。点“已消除的偏差”下的条目，就能并排看见修改前后的同一页。

[![前后对照，第 2 页的正文起点从 20 mm 移到 25 mm](docs/review-zh.jpg)](docs/review-zh.jpg)

安装 [uv](https://docs.astral.sh/uv/) 后，在仓库根目录运行下列命令，打开 `scratch/compare.html` 即可复核，无需安装 Word。

~~~sh
uv sync --locked
uv run docxfoundry audit examples/signal-notes.pdf -p examples/signal.yaml --baseline examples/signal-notes-draft.pdf --html scratch/compare.html --summary
~~~

按 **G** 切换参考线，按 **F** 进入专注模式。离线报告内嵌两个版本的页面图像，分享时注意原稿的保密范围。

## <img src="docs/art/start.svg" width="22" alt=""> 第一次使用

要打开排版规范编辑器并生成配套的四页示例，请在仓库目录中运行下列命令。

~~~sh
uv sync --locked
uv run docxfoundry doctor
uv run docxfoundry demo scratch/example
uv run docxfoundry desktop --lang zh
~~~

选择 `scratch/example` 下的 `input.docx` 和 `policy.yaml`，进入 **排版**，依次点击 **预览改动**、**排版另存**。用自己的模板时，可以先提取规范，再与原文、截图和打印要求核对。下面前两行完成排版，最后一行调用 Windows 桌面版 Word 更新域、重新打开文件并导出。

~~~sh
uv run docxfoundry plan scratch/example/input.docx -p scratch/example/policy.yaml
uv run docxfoundry apply scratch/example/input.docx -p scratch/example/policy.yaml -o scratch/ready.docx
uv run docxfoundry publish scratch/ready.docx -p scratch/example/policy.yaml -o scratch/release
~~~

打开 `scratch/release/review.html` 对照相邻页面。绿色虚线表示要求的位置，橙色实线标出偏差。报告内含完整页面图像，按原稿的保密要求保存。已有 PDF 可直接运行 `uv run docxfoundry audit report.pdf -p print.yaml --html review.html --summary`。

## <img src="docs/art/convert.svg" width="22" alt=""> 选择转换方式

| 使用场景 | 模式 | 得到的文件 |
|---|---|---|
| 按指定模板提交 | `word`、`office` | 由 Microsoft Word 或 LibreOffice 导出的 PDF |
| 阅读学术论文 | `latex` | LaTeX 重新编排的正文、公式和表格，分页可能改变 |
| 继续修改已有 PDF | `layout`、`reflow` | 由 pdf2docx 或 Word PDF Reflow 推断段落与表格 |
| 处理扫描件 | `ocr` | 带分页的识别文字 |
| 保留页面外观 | `facsimile` | 每页一张图片，文字无法直接编辑 |
| 提取文字或交换 Markdown | `text`、`markdown`、`compose` | 纯文本行或带结构的文档 |

先按[转换指南](docs/conversion.md)安装所需引擎。这份[中英双语样张](examples/sampling.pdf)从[同一份源稿](examples/sampling.md)生成，经过 DOCX 再由 LaTeX 编译。PDF 中没有原始修订、引用域和公式树的完整信息，后续编辑应保留原始 DOCX。

~~~sh
uv run docxfoundry convert examples/sampling.md --mode compose -o scratch/sampling.docx
uv run docxfoundry convert scratch/sampling.docx --mode latex -o scratch/typeset.pdf
uv run docxfoundry convert scratch/typeset.pdf --mode layout -o scratch/recovered.docx
~~~

<details><summary>展开查看公式、三线表和中英混排</summary>

<img src="docs/art/academic.png" alt="采样频率与频谱折叠样张" width="560">

</details>

## <img src="docs/art/agent.svg" width="22" alt=""> 让 Agent 只改指定位置

下面的[审阅示例](examples/review.json)修改第一处标题，并在表格的指定单元格中加入批注。把 `REVISION` 换成第一条命令返回的版本号。确认预览结果后去掉 `--preview` 即可另存。

~~~sh
uv run docxfoundry read scratch/example/input.docx --query "Batch 1.1"
uv run docxfoundry patch scratch/example/input.docx --edits examples/review.json --author Reviewer --expect REVISION -o scratch/reviewed.docx --preview
~~~

## 一个 MCP 工具，按需查看参数

客户端只注册 [`docxfoundry`](docs/agents.md)。用 `{}` 查看动作，按名称获取参数。下面第一条命令读取首个标题，再用标题标识读取这一节。第二条生成客户端配置，追加 `--format codex` 或 `--format vscode` 可以切换格式。

~~~sh
uv run --locked docxfoundry call --root examples examples/agent.json
uv run --locked --extra agent docxfoundry mcp-config --root examples
~~~

将 `examples` 换成专用资料目录。新建文件、对比改稿、套用规范和发布可串联执行。外部转换需要单独开启。失败时返回出错步骤，已经生成的文件仍然保留。

## <img src="docs/art/book.svg" width="22" alt=""> Python 接口与开发

~~~python
from pathlib import Path
from docxfoundry import Profile, format_doc, plan

source = Path("scratch/example/input.docx")
profile = Profile.load(Path("scratch/example/policy.yaml"))
proposal = plan(source, profile)
format_doc(source, profile, Path("scratch/formatted.docx"), expected=proposal["revision"])
~~~

[规范字段](docs/policy.md) · [命令示例](docs/recipes.md) · [竞品能力对照](docs/scope.md) · [参与开发](CONTRIBUTING.md)

自动检查覆盖纸张、页眉、页码和选定的水平起点。复杂浮动图、表格跨页效果与扫描件仍需目视复核。只向 Word、TeX、Quarto 等外部程序提供可信材料。

用[英文样稿](examples/aliasing.md)在 Windows 上走完 Word、XeLaTeX 和 PDF 版面还原后，回转文件含两个表格，原生公式数为零。需要继续改公式时请保留原始 DOCX。

[九个项目的源码对照与实现边界](docs/source-notes.md)
