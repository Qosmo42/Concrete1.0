# patent-tool

专利挖掘与技术交底书工作流辅助 CLI 工具，支持：

1. `convert`：将 `.docx` / `.pptx`（zip/OOXML 解析）转换为结构化 Markdown 并抽取嵌入图片。
2. `search-cnipa`：按检索关键词分块调用 CNIPA 公开检索端点（内置合规门禁：遇到人机验证/验证码立即停止抓取并返回 `GATE_DETECTED`，严禁绕过），支持结果合并去重。
3. `merge-search`：对多组检索结果 JSON 按公开号/标题去重、计算关键词命中相关性并生成汇总表。
4. `build-docx`：调用同目录 `build_disclosure_docx.py` 输出带时间戳双格式交底书。
5. `log-iter`：追加迭代历史记录至 `iteration_log.jsonl` 与 `iteration_history.md`。

## 编译（可选，需 Go 1.21+）

```bash
cd tools/patent-tool
go build -o ../patent-tool.exe .
```

> 若当前环境未安装 Go，可直接使用同级的 Python 等价实现：`python tools/patent_tool.py <subcommand> ...`（参数与输出格式完全兼容）。
