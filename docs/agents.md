# One MCP tool for the document workspace

[English](../README.md) · [简体中文](../README.zh-CN.md) · [Sample request](../examples/agent.json)

## Connect a client · 客户端配置

Use a dedicated folder containing only the documents the client may access. Run these commands from the checkout. The first command works with the base package. The other commands install the MCP transport and print settings for the selected client.

~~~sh
uv run --locked docxfoundry call --root examples examples/agent.json
uv sync --locked --extra agent
uv run --no-sync docxfoundry mcp-config --root examples
uv run --no-sync docxfoundry mcp-config --root examples --format vscode
uv run --no-sync docxfoundry mcp-config --root examples --format codex
~~~

Merge **one** generated entry into the client's settings. Use JSON for `mcpServers`, VS Code JSON for `servers` or TOML for `mcp_servers`. Restart the client. The command uses the current interpreter in isolated mode, independent of the launch directory. Regenerate settings if you move the installation or workspace. Keep the agent extra installed when syncing the environment.

将 `examples` 换成单独存放资料的目录。按客户端选择一份配置，合并到现有设置后重启客户端。程序不会替你改全局配置。工作目录或 Python 环境迁移后重新生成。直接运行 `call` 时，省略请求文件即可从标准输入读取 JSON。

## Call `docxfoundry`

The server advertises one tool. Send `{}` to list actions. Each request takes `action` and `params`. For a specific schema, including nested edit fields, ask for it by name.

~~~json
{"action":"help","params":{"action":"patch_docx"}}
~~~

With `examples` as root, this request returns the headings in one manuscript.

~~~json
{"action":"read","params":{"document":"aliasing.md","kind":"heading"}}
~~~

| Task | Actions | Result |
|---|---|---|
| Discover | `help`, `conversion_modes` | Action schemas, enabled routes and missing tools |
| Inspect | `read`, `inspect_docx`, `extract_profile` | Text windows, outline, object inventory and observed settings |
| Write | `create_markdown`, `revise_blocks`, `compare` | New UTF-8 source, structural edits and block changes |
| Review | `track_edit`, `patch_docx` | Tracked Word edits and comments |
| Template | `create_template`, `template_fields`, `fill_template`, `merge_template` | Native Word controls and CSV/JSON batches |
| Review copies | `sharing_inventory`, `compare_word`, `resolve_word` | Sharing indicators and native Word review |
| Format | `plan_format`, `apply_format` | Changes guarded by document and profile revisions |
| Inspect output | `audit_pdf`, `preview_page` | Measurements and PNG crops |
| Deliver | `convert_document`, `release_manuscript` | New artifact or audited release folder |
| Combine | `batch` | Ordered results with references to previous steps |

For `read`, pass `next_cursor` back as `cursor` for Word and Markdown, or `next_page` as `cursor` for PDF. PDF pages start at one. Paragraph indices start at zero. For `compare`, use `baseline` with the same extension. IDs use native Word paragraph IDs where present, otherwise block content and occurrence. Edited content without a persistent ID appears as removal plus insertion. Compare embedded images and PDF geometry separately.

## Linked requests · 串联操作

The [sample](../examples/agent.json) reads the first heading and passes its ID to the next read. A reference such as `{"$ref":"0.blocks.0.id"}` selects a value from a prior result, starting at step zero. A batch is sequential. It stops on the first failure. Completed files remain in place. Inspect `failed_step`, `results` and `error` before resuming. Nested batches are rejected before execution. A successful request can still have an audit status requiring attention.

客户端只需注册 `docxfoundry`。传入 `{}` 查看动作，传入 `{"action":"help","params":{"action":"read"}}` 获取参数。批量操作按顺序执行，出错时保留已完成的文件。通过 `failed_step` 定位失败步骤。文稿版本冲突时重新读取，输出重名时更换文件名。比较正文按段落标识和出现次序配对，没有稳定标识的段落改写会显示为删除和新增。

The result is available as structured content and JSON text. MCP page previews arrive as image blocks. The CLI returns base64. Common failures include `stale_revision`, `access_denied`, `invalid_params`, `output_exists` and `invalid_document`. For `patch_docx` and `revise_blocks` the default is preview. Set `preview` to `false` to save a new file. `track_edit` writes a copy immediately.

## Trust and privacy · 资料范围

Only relative document paths inside the workspace are accepted. The default conversions use in-process PDF text, page images and attachment recovery. To allow an external route, repeat `--allow-conversion MODE` when generating settings or running `call`. External applications can read linked resources with the user's permissions. Use trusted documents and a dedicated workspace. Client settings determine where document content and page images go.

默认只开放本地提取、整页图像和内嵌源稿恢复。外部程序可能读取引用资源。仅为可信资料开启需要的转换模式。客户端可能将正文和预览图发往模型服务。

## What changed between exports? · 两次导出的差异

Call `audit_pdf` with `{"document":"final.pdf","profile":"print.yaml","baseline":"draft.pdf"}`. Both PDFs use the same profile. Findings refer to one-based physical pages. The optional `comparison` contains resolved checks, counts of new and persistent issues, and lists of unmatched page numbers in both versions. Check `unmeasured` in both the report and the comparison. Pagination changes can move content across page numbers.

For `patch_docx`, each item in `items` gives the source paragraph, table membership, action, text and a zero-based half-open range `[start, end)`. Offsets count Unicode code points. Keep this result as private as the source.

`audit_pdf` 可传入 `baseline`。两版共用同一份规范，按正文内容配对，按物理页号检查打印规则。正文重新分页时，应另行核对内容。批量审阅的 `items` 逐项记录原段落、表格位置标记、动作和原文范围，起点包含在内，终点不含。返回内容可能含有原文。

## Read, edit and publish

1. Read `examples/aliasing.md` using `read` with `kind="heading"`. Reuse a returned `id` as `section`. A section includes nested headings up to the next peer or parent. DOCX cell coordinates are one-based physical table, row and cell indices. Merged cells can span visual columns.
2. Pass `revision`, a new output path and `operations` to `revise_blocks`. A target is an ID from the current revision. IDs use Word paragraph IDs where available and content plus occurrence otherwise. Re-read after writing. Each operation in a batch addresses distinct blocks.
3. Both formats accept `replace`, `delete`, `insert_before`, `insert_after` and `move_after`. For moves, `value` is the destination ID. A heading edit affects the heading block alone. Word also supports `style`, `split` (offset as a string) and `merge_next` (optional joining text). Use `patch_docx` for tracked inline edits. Structural edits produce a separate copy without tracked changes.
4. For trusted workspaces, enable `--allow-conversion word` or `--allow-conversion office`, and `--allow-conversion compose` for Markdown. Pass the chosen renderer to `release_manuscript`. Read `audit.status` before sharing any output.
5. For an overflow, `preview_page` accepts `box_mm` as left, top, right and bottom coordinates measured from the top left. Expand the rectangle for context around thin rules.

The running server keeps a single manuscript index keyed by file metadata. Writing checks the full source revision. Restarting the service clears the index.

~~~sh
uv run docxfoundry read examples/aliasing.md --kind heading
uv run docxfoundry revise examples/aliasing.md --operations changes.json --expect REVISION -o scratch/edited.md
~~~

Replace the placeholders with values from the read result. Add `--write` to commit the preview.

~~~json
[{"target":"BLOCK_ID","action":"replace","value":"## Reading the sampled spectrum"}]
~~~

The help response groups actions under `categories`. Each action still accepts `params`. For `revise_blocks`, a Word insertion can supply `paragraphs` containing text, a named paragraph style and an optional page break. For `release_manuscript`, `screen: true` also generates the centered reading edition, and `status` covers both editions. `compare_word` and writes from `resolve_word` require `--allow-conversion word`.
