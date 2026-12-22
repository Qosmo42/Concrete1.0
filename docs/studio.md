# DocxFoundry Studio

[English](../README.md) · [简体中文](../README.zh-CN.md) · [Engines](conversion.md)

## Getting started

From a checkout with uv and Node.js installed, run the following commands. The browser and Tauri share a React and TypeScript build. The Python process owns file operations, compilation and PDF measurements.

~~~sh
uv sync --locked
npm ci --prefix studio
npm run build --prefix studio
uv run docxfoundry studio
~~~

On Windows, `start.cmd` builds missing assets and refreshes an older build in a Git checkout. It launches the Tauri window with Python 3.12 and WebView2. A wheel built after the frontend build includes all browser assets. Install the `desktop` extra for the native window on Windows with Python 3.12 or 3.13. A CLI-only install can use the existing `desktop` form editor if Tk is present.

Studio serves one local session on a random loopback port. The URL fragment is a session key. Keep it private. Temporary uploads are removed on graceful shutdown. Close the native window or stop the server with Ctrl+C. Save edits before closing. Downloaded files remain on disk.

| Action | Shortcut or control |
|---|---|
| Open local documents | Ctrl+O or drop files |
| Save the active Markdown or TeX buffer | Ctrl+S |
| Jump to a heading or open tab | Ctrl+K |
| Edit and preview Markdown | Split |
| Read a Word file as text | Open DOCX |
| Review a PDF against a profile | Open PDF, load YAML or JSON, optionally select an earlier PDF, then Review PDF |
| Build a delivery folder | Publish package returns a ZIP with DOCX, PDF, HTML and a JSON receipt |

The editor previews Markdown with tables and mathematical notation. External images appear as labels. Inline PNG, JPEG, WebP and GIF data URLs can be shown. Use the final PDF for pagination. DOCX reading mode shows document structure. A browser upload only includes the selected files. Compile from the CLI when your manuscript depends on adjacent images or bibliography files. Use external engines only for trusted documents.

## Markdown to publication

The `article` route uses Pandoc and a TeX compiler. The `release` command uses Word or LibreOffice for template-based pagination. Use an unused destination for each run.

~~~sh
uv run docxfoundry convert examples/aliasing.md --mode article -o scratch/article.pdf
uv run docxfoundry convert examples/aliasing.md --mode compose -o scratch/paper.docx
uv run docxfoundry release examples/aliasing.md -p examples/article.yaml --renderer word -o scratch/publication
~~~

The release receipt contains profile and source revisions, the formatting plan and the final audit. Exit code 2 leaves the complete package available for inspection when issues remain. Check the receipt before distributing the result. For a PDF that must preserve its original source, explicitly request `--embed-source`. Recipients can recover the entire input, including hidden text, comments, earlier sections and tracked edits in a Word file. Omit this option when distributing a reading copy.

## 中文操作

在 Windows 上双击 `start.cmd` 启动原生窗口。源码首次构建需要 uv 和 Node.js。写作时可以拖入多个文件，用 Ctrl+K 找章节，用 Ctrl+S 下载当前文稿。预览中的公式使用 MathML，最终分页以导出的 PDF 为准。

- 写作和阅读可直接打开 Markdown、Word、TeX 或 PDF。Word 阅读视图展示正文和标题，PDF 视图按滚动位置加载页面。
- 转换面板按文件类型列出可用路径。生成学术 PDF 需要 Pandoc 和 XeLaTeX。引用本地图片或文献库时，在原稿目录用 CLI 编译。
- 模板排版请用“生成交付包”。程序应用规范后调用 Word 或 LibreOffice，输出可编辑文稿、成品 PDF、逐页报告和处理记录。未通过的项目会留在报告里。
- “内嵌完整原稿”默认关闭。启用后，收件人能提取包括批注、修订和隐藏内容在内的完整原稿。普通 PDF 回转不会自动恢复原生公式。

本地会话地址包含密钥。关闭原生窗口或在终端按 Ctrl+C 后，会话结束。请先保存修改。

## Comparing versions

Open the current Word or Markdown file. Under **Compare text**, choose an earlier version of the same type and run the comparison. Paragraph positions shown in Studio start at one. A moved block shows its old and new positions. Markdown block IDs derive from content and occurrence, so rewriting a block normally yields one removal and one addition. A new edit invalidates the displayed comparison. Use PDF review to compare rendered pages.

**Fit inline tables to column** requests full column width and centers top-level inline tables. With a custom profile, use `fit_tables: true`. The setting defaults to off. For older documents, the preview also lists a document-wide change to Word compatibility mode 15. This can change pagination. Preview the affected tables before applying it. Floating tables, nested tables and direct cell widths remain untouched. Check the exported PDF for wide cell content.

**Ctrl+K** opens commands, files and headings. Use the arrow keys to select a result and Enter to open it. Escape closes the palette. When a group of files includes a broken document, Studio opens the readable files and identifies the failures. Text sources must be UTF-8.

The format list shows unavailable engines and their missing dependencies. Detection checks executable paths or the local Word registration. It does not compile a document or verify installed fonts. After changing engine paths, reload Studio. Save source edits before reloading.

## 改稿与发布

打开当前版本，在“比较正文”中选择同格式旧稿。界面中的段落位置从 1 开始，移动记录同时显示新旧位置。Markdown 按内容和出现次序识别段落，改写通常显示为删除旧段并新增一段。检查印刷位置时，请在 PDF 复核中选取旧版 PDF。

勾选“表格适配正文宽度”后预览改动。使用外部规范时，在规范中设置 `fit_tables: true`。该选项默认关闭。启用后，正文中的顶层嵌入式表格居中并设置为整栏宽度。旧文档会在预览中列出整篇文档的 Word 兼容模式调整，调整到模式 15 可能改变分页。浮动表格、嵌套表格和单元格宽度不变。含长公式或长链接的表格还需核对实际 PDF。

按 **Ctrl+K** 后可用方向键选择命令、文件和章节，回车执行，Esc 退出。混合导入时，损坏的文件单独报错，其余文件可以继续使用。文本稿使用 UTF-8 编码。导出菜单会显示缺失的程序，检测不包含字体和宏包。调整引擎配置后，先保存文稿再刷新工作台。
