# Policy reference

Run `docxfoundry schema` for the complete machine-readable schema. YAML and JSON read and write the same model. All lengths inside layout objects are millimetres. Type sizes and fixed line spacing are points.

```yaml
schema_version: 1
name: Lab booklet
page_mm:
  width: 210
  height: 297
  left: 25
  right: 25
  top: 30
  bottom: 25
  gutter: 10
  binding: left
headers:
  odd: Lab notebook
  even: School of Engineering
  from_section: 2
  from_page: 3
  font: Times New Roman
  east_asia: 宋体
  size_pt: 9
body_page: 5
anchor: first
folio: "-{n}-"
tolerance_mm: 0.5
styles:
  Normal:
    size_pt: 12
    line_pt: 20
    latin: Times New Roman
    east_asia: 宋体
evidence:
  page_mm: Print specifications, page 2
```

This example assumes a cover section, running heads beginning on physical page 3, and a body with its first numbered page at physical page 5. It is not the demo's layout. Use `demo` to generate a matched pair.

## Decide which evidence wins

- `extract` reads section settings and explicit paragraph styles in use. It omits inherited and direct run formatting, and does not read pictures or interpret instructions. Compare the proposed settings with the printed guide. The `inspect` command lists candidate requirements and embedded images for that review.
- Section and page indices start at one. `section_mm` maps a section number to its complete replacement page layout. For a mixed-layout PDF, set `page_sections` to physical start pages and section numbers, for example `{1: 1, 5: 2}`. Word mirroring is document-wide.
- `left` fixes the origin at left + gutter. For `mirror`, the origin on even sheets is the right margin. Do not treat the alternating origin in a book as a fault. Top binding and right-to-left binding need manual handling.
- A headers policy opts into overriding simple running headers, including their formatting. It uses a nested Word PAGE condition instead of Word's different-odd/even switch. Check page-number parity after section restarts. The renderer must support Word fields. Distinct first-page and rich stories may require manual review. Omit the policy to keep headers if no conflict exists.
- `styles` changes named paragraph style definitions. Local overrides stay in place. Line spacing must be a fixed value when specified. The normal layout operation does not rewrite text.
- `anchor: none` (default) skips horizontal text measurement. `first` compares the first body line; `leftmost` compares the leftmost body line. Use only with a matching document structure. Indented first lines, hanging bullets, centered titles, rotated pages and multiple columns may need a different check. Physical PDF page coordinates start at the page edge. Text outside the vertical margins is treated as a header or footer.
- `folio` is a check, not an edit. It matches the footer text using `{n}` for consecutive body numbering. An omitted header or folio rule causes no check. Header and footer comparisons ignore whitespace. The PDF audit checks sheet size and enabled rules only. No OCR, arbitrary visual judgments or typeface verification are implied. A page without text is marked for manual review.

## File boundaries

Originals are never selected as destinations. A new file or directory name is required. The HTML contains embedded page images; do not share it more widely than the input. For an agent, grant a dedicated workspace containing only permitted material. A rooted MCP service limits path selection, not native process capabilities. Keep untrusted files away from Word and Quarto. They can process fields, linked material or project code.

An output marked `pass` refers to the enabled rendered checks. A successful `apply` means the main text, math text, field instructions and counted object inventory survived the edit, not byte equality of every package part. Digitally signed or macro-enabled input is refused. Keep the original for proprietary Word extensions and confirm using the target editor.

## Object bounds and page alignment

`check_bounds` defaults to true. PDFium reports axis-aligned object envelopes for text, vector paths, images and forms. The audit checks objects intersecting the body, skips full-page backgrounds within tolerance and records the largest overrun on each edge in millimetres. A stroke envelope can be larger than its visible ink. Clipping paths, rotated text, page decorations and objects entirely in a header or footer need visual review.

The comparison matches unique normalized body lines, weighted by length. Both pages must choose each other and share more than half their distinct line content in both directions. Unpaired pages include ambiguous matches. `added_pages` and `removed_pages` list unmatched current and earlier numbers respectively. Each version applies parity and section rules using its own physical numbers. Review `moved` for changes to page location.

## Table fit and publishing

`fit_tables: true` sets the preferred width of top-level inline tables to 100% and centers them. Earlier Word compatibility modes place table padding outside the preferred area. If needed, the preview lists a document-wide change to compatibility mode 15. Inspect the new pagination before delivery. The default is `false`. This option leaves floating and nested tables alone.

`release --renderer office` translates generated running heads into separate odd and even stories in a temporary print file. A fixed left gutter is added to the left margin of that file. The delivered Word document keeps its nested fields and original binding semantics. Direct `convert --mode office` uses the input as provided. Use `release` when applying a running-head policy.

`fit_tables: true` 会将正文顶层嵌入式表格居中，首选宽度设为整栏。旧文档还会在预览中列出兼容模式变更。应用后需复核分页。使用 LibreOffice 按规范发布时，临时打印稿使用独立奇偶页页眉，并将固定左装订线并入左页边距。交付的 Word 文档保留条件域和装订线。

## Advanced running head and bookmark checks

For a template with multiple experiments, set `headers.section_titles` to map Word section numbers to odd-page titles. `headers.even` remains the default even-page text. Set `page_sections` to map physical PDF starts to their corresponding Word sections. Word fields follow its PAGE number, while the audit uses the physical sheet. If a source restarts its page number, verify its parity after export.

Add `headers.verify` to measure the PDF. `fonts` lists accepted PDF font names without subset prefixes. `size` checks the configured running head size. `rule` checks for a horizontal vector rule below the heading spanning the text width. `rule_tolerance_mm` controls endpoint tolerance. These checks are opt-in.

`bookmarks` maps exact outline titles to a physical `page` and optional `recto: true`. The cited outline entry must resolve uniquely. Bookmarks are verified separately from the visible TOC and its internal hyperlinks.

~~~yaml
bookmarks:
  "1. Observation": {page: 1, recto: true}
headers:
  odd: Field notes
  even: Materials laboratory
  size_pt: 9
  verify: {size: true, rule: true}
~~~
