# Document conversion · 文档转换

[English](../README.md) · [中文](../README.zh-CN.md) · [MCP](agents.md)

## Install only the engine you need · 按需安装

Run `uv run docxfoundry doctor` to see the discovered executables. Engines are separate installations. Use absolute paths under `[tools]` in `~/.config/docxfoundry/tools.toml` for tools outside PATH. The file belongs to the current user and is optional. Avoid committing private paths.

运行 `doctor` 查看已发现的程序。引擎独立安装。已安装在其他目录时，可在当前用户主目录的 `.config/docxfoundry/tools.toml` 中填写实际路径。

~~~toml
[tools]
pandoc = 'C:\Programs\Pandoc\pandoc.exe'
xelatex = 'C:\Programs\TinyTeX\bin\windows\xelatex.exe'
~~~

| Engine | Installation | Intended use |
|---|---|---|
| word, reflow | Desktop Microsoft Word on Windows | Word pagination, or PDF import where Office provides a working PDF converter |
| office | [LibreOffice](https://www.libreoffice.org/) with soffice on PATH | Cross-platform PDF export in an isolated user profile |
| latex | [Pandoc](https://pandoc.org/) or Quarto with XeLaTeX or [Tectonic](https://tectonic-typesetting.github.io/) | Academic reflow |
| layout | `uv tool install pdf2docx==0.5.13` | Reconstruct editable paragraphs and tables. Review the external tool's licensing before distributing it |
| text, facsimile | Included PDFium | Recover text lines or keep a full-page image |
| ocr | [Tesseract](https://github.com/tesseract-ocr/tesseract) with language files | Scanned pages, one OCR pass per page |
| compose, markdown | Pandoc or Quarto | Markdown to DOCX, DOCX to GitHub Flavored Markdown |

## Print fidelity · 保留模板

~~~sh
uv run docxfoundry convert thesis.docx --mode word -o final.pdf
uv run docxfoundry convert thesis.docx --mode office -o alternate.pdf
uv run docxfoundry render final.pdf --page 2 --dpi 160 -o page2.png
~~~

Word refreshes fields on a working copy, saves and reopens it, then exports print-quality PDF with heading bookmarks and document structure tags. Use `publish` when the refreshed DOCX should also be retained. LibreOffice uses its own layout engine. Font substitution can change line breaks.

有学校模板、封面、指定页眉和装订要求时，优先使用 Word。要同时保留刷新后的 DOCX 和 PDF，使用 `publish`。LibreOffice 的分页可能与 Word 有差异。

## Academic reflow · 学术重排

~~~sh
uv run docxfoundry convert paper.docx --mode latex --toc -o article.pdf
uv run docxfoundry convert paper.docx --mode latex --tex tectonic --font "Noto Serif CJK SC" -o reading.pdf
~~~

If the document has a separate title section followed by a cached Word contents section, inspect the section numbers before reflow. To omit sections 1 and 2 and create a fresh table of contents, add `--from-section 3 --toc`. This choice excludes all earlier content in the PDF. The original is unchanged.

如果封面、原始目录、正文各自分节，可用 `--from-section 3 --toc` 仅保留第三节起的内容并重建目录。使用前请先确认分节位置。需要完整封面、题注目录及原始页码时，选择 Word 原生导出。

The A4 article uses 11 pt text, 25 mm side margins, 26 mm top and 27 mm bottom margins, and a 1.18 line stretch. Pandoc maps supported Word equations to mathematical notation. Complex embedded objects, existing TOCs and section layouts can change. Only request `--toc` if another contents list is needed. A first Tectonic build may download TeX packages.

Chinese text uses xeCJK with a system font. Windows defaults to SimSun, macOS to Songti SC and Linux to Noto Serif CJK SC. Choose a font covering the source language. For [TinyTeX](https://github.com/rstudio/tinytex-releases) start with TinyTeX-1. If the document uses underlining, complex tables and mixed scripts, install the corresponding TeX packages. The exact dependencies also depend on the Pandoc template.

~~~sh
tlmgr install xecjk setspace ulem soul multirow footnotehyper l3experimental accsupp
~~~

LaTeX 会重新计算字距、表格宽度和分页。中文下划线使用 xeCJK 的断行处理。若源稿已经包含目录，请检查是否需要额外生成目录。排版后仍需确认长表、图片、段落边界及公式符号。

## Recover a PDF · 从 PDF 恢复文稿

~~~sh
uv run docxfoundry convert report.pdf --mode layout -o editable.docx
uv run docxfoundry convert report.pdf --mode text -o lines.docx
uv run docxfoundry convert scan.pdf --mode ocr --dpi 300 --language chi_sim+eng -o ocr.docx
uv run docxfoundry convert report.pdf --mode facsimile --dpi 200 -o pages.docx
~~~

Use `layout` for a born-digital PDF. It infers structure, so review merged cells, formulas, columns and reading order. `reflow` depends on the Office PDF converter and can fail even when Word exports PDF successfully. `text` preserves extracted lines and starts a section per original page. `ocr` reads rendered pages, including pages with an existing text layer. Neither text route guarantees the same page count. `facsimile` anchors one raster image to each page. It does not recover editable glyphs.

还原表格时先用 `layout`。需要识别扫描件时先运行 `tesseract --list-langs` 确认语言包。仅需保留页面外观时选 `facsimile`。文字提取与 OCR 都可能重新换页。PDF 逆向恢复的公式、引用域、表格和修订数量应与原始文件分别核对。

External engines run locally with your account's file access. Process trusted inputs only. Output filenames must be new. A nonzero exit code means conversion failed. The JSON result lists the route, file digest and available document measurements.

## Markdown and source recovery

| Route | Input | Output | Notes |
|---|---|---|---|
| `article` | Markdown | PDF | Pandoc and XeLaTeX or Tectonic, optional `--toc` |
| `word-tex`, `md-tex` | DOCX, Markdown | TeX | Standalone text with external media references |
| `tex-word` | TeX | DOCX | Pandoc translates supported mathematics to native Word equations |
| `pdf-md` | PDF | Markdown | Extracted text and physical page comments, `needs_ocr` identifies image-only pages |
| `recover-word`, `recover-md` | PDF | DOCX, Markdown | Extract an explicitly embedded original, without conversion |

~~~sh
uv run docxfoundry convert examples/aliasing.md --mode article --embed-source -o scratch/with-source.pdf
uv run docxfoundry convert scratch/with-source.pdf --mode recover-md -o scratch/recovered.md
~~~

**Private source warning.** The attachment contains the whole source file. It can expose comments, revision history and omitted sections. It contains no adjacent files. Keep `--embed-source` off for a reading copy. Recovery returns the attached bytes even if someone later edits the PDF. It does not establish authorship or that both versions still match.

**原稿隐私。** 开启 `--embed-source` 后，收件人能提取完整原稿，包括批注、修订和未排入 PDF 的部分。普通 PDF 没有这份附件，仍需按用途选择版面还原、文字提取或 OCR。
