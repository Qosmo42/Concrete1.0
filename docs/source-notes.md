# Source review for DocxFoundry 0.5

[Feature scope](scope.md) · [Agent protocol](agents.md) · [Sample inputs](../examples)

The first column links to specific source revisions. The middle column identifies the design question that guided the review. The last column describes the corresponding behavior in this repository. These are source comparisons, not speed or accuracy rankings.

| Source | What to study | DocxFoundry behavior |
|---|---|---|
| [PDF.js](https://github.com/mozilla/pdf.js/blob/89c957dbc795793b7d6b5b98f305b9e1b4ef45c8/web/pdf_thumbnail_viewer.js) | How do `forceRendering` and `scrollThumbnailIntoView` prioritize nearby pages? | The [viewer](../src/docxfoundry/assets/review.js) assigns thumbnail image sources near the visible rail and keeps the active page in view. All page images are still embedded at export time. Large reports consume memory proportional to the embedded images. |
| [OfficeCLI viewer](https://github.com/iOfficeAI/OfficeCLI/blob/b7f745c47e596795ca699e083dc23a43eed23c88/src/officecli/Resources/preview.js) and [preview policy](https://github.com/iOfficeAI/OfficeCLI/blob/b7f745c47e596795ca699e083dc23a43eed23c88/src/officecli/Core/PreviewCsp.cs) | How do clicks, keyboard navigation and an offline script work together? | Thumbnails share a click handler. Arrow keys and the page box use the same navigation routine. The [exporter](../src/docxfoundry/review.py) hashes the inline script and escapes document data before embedding it. |
| [SuperDoc](https://github.com/superdoc-dev/superdoc/blob/fecb1c2b85233a62d56916cd6950dabef0faf957/packages/superdoc/src/helpers/v2-review-target-sidebar-sync.ts) | How does selecting a review target keep the sidebar and document synchronized? | Page selection highlights related findings. Selecting a resolved finding opens both versions at that page. Each matched sheet displays its own physical page number. There is no collaborative editor. |
| [Stemma apply](https://github.com/stemma-sh/stemma/blob/c0f307927506ea691c04de26cca9f62ec9d9c268/stemma-cli/src/apply.rs) and [semantic hash](https://github.com/stemma-sh/stemma/blob/c0f307927506ea691c04de26cca9f62ec9d9c268/stemma-engine/src/semantic_hash.rs) | How can a caller tell which operations were applied to which version? | [Patch](../src/docxfoundry/editing.py) returns original paragraph ranges, table membership, action and text in preview and write modes. The revision covers the entire file. A changed document requires a fresh read. |
| [docx-format](https://github.com/sakzero/docx-format/blob/a0997a96ad2c2a71889b8b710229eb4c3d09d992/src/docx_format_agent/audit/pdf.py) | Which measurements describe a rendered page? | [Page checks](../src/docxfoundry/pages.py) record physical dimensions, text origins and expected values. Reuse one profile for both PDFs and pair findings by matched body content and check. |
| [paper_format_agent](https://github.com/zxyasfas/paper_format_agent/blob/f17a9e4e7e01eb90085ac24c841e52a25a93ab06/paper_format_agent/quality.py) | How can formatting preserve body and table content? | [Document signatures](../src/docxfoundry/document.py) include text in table cells, formula text, fields and object counts. The saved copy is reopened. This check does not compare individual image pixels. |
| [Format Agent Workbench](https://github.com/KaguraNanaga/format-agent-workbench/blob/81e1037f627f32262ef824065922e0621c230be7/app.py) and [apply](https://github.com/KaguraNanaga/format-agent-workbench/blob/81e1037f627f32262ef824065922e0621c230be7/core/apply.py) | How can a user see the scope of a formatting pass? | [Formatting](../src/docxfoundry/desktop.py) shows target, before and after values. After a preview, applying the same source and profile paths checks both revisions. Arbitrary per-table overrides remain outside this editor. |
| [DocFormatTool](https://github.com/NeoHotaru/DocFormatTool/blob/40f22ca37f4b856ad6d59a3382c1570e5d7ca67d/app/main.py) and [quality log](https://github.com/NeoHotaru/DocFormatTool/blob/40f22ca37f4b856ad6d59a3382c1570e5d7ca67d/engine/qc_log.py) | How do users move between tasks and revisit an earlier result? | Four task views keep source and profile selections. Session history reopens saved results and copies JSON. It is cleared on exit. |
| [Academic Word](https://github.com/dongtingshuo/academic-word-codex-skill/blob/39356f157e27a83252bdfac31dac90d52e537c93/artifact-template-academic-word/scripts/academic_word.py) | How do styles and numbering survive a template change? | The formatting signature includes paragraph, run and table style references, list IDs and nesting levels. This checks references in order, without reconstructing the template’s numbering definitions. |

## Reproduce the comparison

Run the [quick start](../README.md). In the draft, body text on physical page 2 starts at 20 mm. In the final PDF it starts at 25 mm. Both exports share a 25 mm target and 0.5 mm tolerance. Reversing the two inputs changes the result from resolved findings to new findings. Repeating the draft as both inputs leaves persistent findings.

Inserting a new introduction moves the draft’s offset from page 2 to page 3. The comparison keeps the finding open and shows its old page number. Pages with insufficient shared text are listed separately. See the [matching rule](policy.md).

## Additional source reading

- [Pandoc Word writer](https://github.com/jgm/pandoc/blob/main/src/Text/Pandoc/Writers/Docx/OpenXML.hs) handles the conversion of supported math to OMML. The Word export keeps those objects and adjusts flow properties on generated paragraphs and tables.
- [pdf2docx page model](https://github.com/ArtifexSoftware/pdf2docx/blob/master/pdf2docx/page/Page.py) represents page geometry and sections. Layout reconstruction remains a separate conversion from checking the final PDF against a profile.
- [Docling PDF pipeline](https://github.com/docling-project/docling/blob/main/docling/pipeline/standard_pdf_pipeline.py) separates page processing stages. Studio requests page renders near the viewport and releases discarded images. PDFium calls remain serialized within a process.

## Client design

| Source file | Detail reviewed | Implementation |
|---|---|---|
| [MarkItDown MCP](https://github.com/microsoft/markitdown/blob/main/packages/markitdown-mcp/src/markitdown_mcp/__main__.py) | A single conversion function is easy to discover. | [The transport](../src/docxfoundry/agent.py) advertises a single name. The caller can request the schema for just one operation. Inputs are local workspace files. |
| [GitHub MCP Server](https://github.com/github/github-mcp-server/blob/main/pkg/github/tools.go) | Default tool selection and inventory metadata. | [Route metadata](../src/docxfoundry/routes.py) records dependencies once. The selected workspace exposes only approved conversion routes. |
| [VS Code quick input](https://github.com/microsoft/vscode/blob/main/src/vs/platform/quickinput/browser/quickInputController.ts) | Keyboard focus, acceptance and active-descendant updates. | [The palette](../studio/palette.tsx) keeps keyboard focus in the input, identifies the active option for assistive technology and avoids handling Enter during IME composition. |
