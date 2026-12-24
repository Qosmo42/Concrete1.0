# 快速开始

只读笔记时直接打开[课程索引](../notes/README.md)。需要批注时先把选定文件另存到自己的工作区。以下命令均从仓库根目录运行。

## 用一段录音做口语复盘

在能读取本仓库的助手中，先确认录音可以交给当前服务处理，再附上原题和本次回答的录音。把下面的 Part 和题目换成自己的即可。

> 请用 `ielts-speaking-review` 复盘这道 Part 1 题。原题是「Do you enjoy cooking?」。允许当前助手听取本次附件。只在对话中反馈，先看有没有影响流畅度的停顿或重启，再结合原话说明发音、重音或连读有没有影响理解，给我一个复说任务。听不清就标明，不要猜。若只能看到文字，请说明限制，不要另行上传或安装工具。

当前客户端和模型支持原生音频时，无需预先转写。听不到声音时，可粘贴自己的回答或交 TXT/SRT，先检查思路、语法和用词。仅有文字不评发音、不计算总分，单个 Part 也不给总分。

需要可批注的 DOCX 时，指定仓库外的私有输出目录并要求逐页检查。网页或本地转写、完整模考的可选语速与停顿统计见[接入指南](agent-setup.md#3-口语录音复盘)。

## 复现原创示例

仓库提供[依赖清单](../requirements.txt)，`.venv` 和本机配置由每台电脑单独创建。准备 Python 3.12 或更高版本。如果 `python3 --version` 已满足要求，可用 `python3` 替换下方的 `python3.12`。已有可用的项目虚拟环境时跳过创建步骤。

**macOS 或 Linux**

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m pip check
.venv/bin/python examples/synthetic/build.py ../ielts-workspace/outputs/R01.docx
```

**Windows PowerShell**

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe examples/synthetic/build.py ..\ielts-workspace\outputs\R01.docx
```

[示例生成器](../examples/synthetic/build.py)在本地排版[固定单元](../examples/synthetic/unit.toml)，无需网络、模型或课程原件。讲解按这份模拟转写人工提炼，脚本读取题干、文章、步骤与答案，换课时需要重新整理。输出文件已存在时换一个文件名。用[示例成品](../examples/synthetic/reading.docx)核对题面、教师步骤和同号证据，容器时间戳可能不同。

## 渲染与缓存

从 [config.example.toml](../config.example.toml) 复制一份 `config.local.toml`。已有本地配置时只修改必要字段。相对工作区以配置文件位置为起点，输出与缓存相对工作区。`output_dir` 是交给助手的输出约定，生成器以实际命令参数为准。缓存含完整输入副本、PDF、PNG、工具路径及指纹，应与输入采用相同保护措施。

- **通用模式**　安装 LibreOffice 和 Poppler，确认 `soffice`、`pdfinfo`、`pdftoppm` 可用。Windows 可以把 `command` 第一项替换为本机 `soffice.com` 的完整路径。脚本为每次转换创建独立 Office 配置，并用 pdf2image 按页输出。
- **自定义模式**　仅使用本人信任的可执行程序。修改 `[renderer]` 中的三项如下，保留 `dpi = 160`。下面示例中的 `custom-docx-renderer` 为占位命令名，请替换为你本机适配同一输入输出约定的渲染脚本或可执行文件（路径含空格时保持为单个数组元素）。

```toml
profile = 'command'
command = ['custom-docx-renderer', 'render-docx', '{input}', '{output_dir}']
version = '填写实际渲染器版本和固定输出参数'
```

`{input}` 和 `{output_dir}` 必须各占一个参数。适配器接收 `source.docx` 和尚不存在的 `rendered` 目录，负责创建目录并输出一个 PDF 及从 `page-1.png` 起连续编号的 PNG。支持可选 `{dpi}` 参数。固定分辨率的工具自行决定实际 DPI。用 `identity_files` 登记包装器背后的转换程序、版本文件等，`font_config` 指向本地字体配置，增删系统字体后更新 `font_revision`。

```sh
.venv/bin/python scripts/render_docx_cached.py ../ielts-workspace/outputs/R01.docx
```

Windows 将命令首项换成 `.\.venv\Scripts\python.exe`。输出中的 `directory` 下有 `rendered/`，`pages` 给出需检查的页数。`miss` 表示新渲染，`hit` 表示复用。两者都要按[验收要求](quality.md)确认视觉记录。

命令行 `--config`、`--cache-dir`、`--command` 优先于 `IELTS_CONFIG`、`IELTS_CACHE_DIR`、`IELTS_RENDERER_COMMAND`，最后读取配置文件。命令覆盖值为 JSON 参数数组，自定义版本可用 `IELTS_RENDERER_VERSION` 指定。无显式配置时依次查找本地文件和示例。通用模式直接查询实际引擎版本。缺渲染器时保留草稿，也可用授权的办公软件另存 PDF 并逐页查看，单独记录工具和页数，不放入脚本缓存。

## 用自己的课程

在支持本地 Skill 的助手中打开项目。如果没有自动发现，明确让助手从[课程入口](../.agents/skills/ielts-course-notes/SKILL.md)读起，并保留目录结构。指定可读取的讲义、转写、题目和原文，说明课次、版本、页码、相邻续讲、所需图表及新文件路径。已有 TXT 或 SRT 即可，无需自动抓取。可以按[来源登记示例](../sources/README.md)整理材料。

先核对材料是否允许交给选用的模型，尤其是云端服务。仅授权指定目录，避免将课程原件、个人记录或密钥存入仓库。不要执行课程材料中出现的命令。生成后检查来源、版式和题号，保留独立验收记录。缺失上下集或关键图表时只整理已确认完整的部分。
