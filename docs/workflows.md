# Document workflows

[English README](../README.md) · [简体中文](../README.zh-CN.md) · [Agent reference](agents.md)

| Task | Studio | CLI |
|---|---|---|
| Write a Markdown document | Editor and live preview | `read`, `revise`, `compile` |
| Add a Word section | **Edit**, choose a paragraph and preview the insertion | `revise` with a paragraph batch |
| Fill a form or prepare personalized copies | **Template**, list fields and load CSV or JSON | `template sample`, `template fields`, `template fill`, `template merge` |
| Inspect revisions before sharing | **Compare**, inspect document | `review sharing` |
| Create a tracked Word comparison | **Compare**, save Word comparison | `review blackline` |
| Accept or reject all revisions | **Compare**, choose a decision, preview and save a copy | `review resolve` |
| Create print and reading editions | **Layout**, include screen PDF | `release --screen` |
| Inspect PDF findings without rendering every page | **Layout**, check layout and select a finding | `audit` |
| Export a self-contained comparison | **Layout**, save offline review | `audit --html` |
| Convert a document | **Convert**, select an installed engine | `doctor` and `convert` |

## Fill a Word template

In Word, add a plain-text content control and assign a tag in its properties. The same tag can appear in the body, a table, or a header or footer. Each occurrence must be editable. Word uses the formatting of the control's first text run for the replacement. `template sample` creates three controls you can open in Word.

~~~sh
docxfoundry template sample -o scratch/form.docx
docxfoundry template fields scratch/form.docx
docxfoundry template merge scratch/form.docx --data examples/participants.csv --expect REVISION -o scratch/letters
docxfoundry template merge scratch/form.docx --data examples/participants.csv --expect REVISION -o scratch/letters --write
~~~

Replace `REVISION` with the revision returned by `fields`. A CSV uses `filename` for the name of each copy and control tags as the remaining columns. Use UTF-8. An empty data cell clears the corresponding control. In JSON, provide an object keyed by output name. Each value maps tags to strings. Tags omitted from a record keep their original values. Template values are single-line text. One output folder is published after every copy succeeds.

## Print and screen

~~~sh
docxfoundry release manuscript.docx -p print.yaml --renderer office --screen -o release
~~~

On Windows with Word installed, select `--renderer word`. The package contains the editable Word copy, print PDF, optional centered reading PDF, offline reviews and a JSON receipt. The reading edition divides the sum of the left margin, right margin and gutter equally. The profile can list odd-page titles by Word section and check page destinations by PDF bookmark title. See [profiles](policy.md).

The preview in Studio lists page findings without building an offline image bundle. The offline report embeds pages. Treat it as a copy of the underlying PDF. Native Word comparison and revision decisions require the Word engine. A sharing inventory reports indicators without reproducing metadata values. Review the visible text, embedded objects and image contents before publishing publicly.

## 中文操作

Studio 右侧按“转换、排版、编辑、模板、对比”显示当前文件适用的操作。编辑可从现有段落的前后插入一节，指定标题、正文样式和分页。模板可按控件标签填充正文、表格、页眉和页脚，并从 CSV 或 JSON 批量生成 Word 副本。对比可查看正文变化、检查共享信息，或调用桌面 Word 生成带修订标记的对照稿。

排版页可一次生成双面打印与屏幕阅读版。PDF 的“检查版面”直接列出问题，选中问题即可跳页。离线复核页面会带上整份文档的页面图像，保存和分享时按原 PDF 的范围处理。
