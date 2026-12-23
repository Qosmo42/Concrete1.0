# 离线核对工具

在技能目录下运行 `scripts/reconcile.py`。需要 Python 3.9 或更高版本，只用标准库。工具读取本地导出，不联网、不调用 API、不写入文献库。原始导出和报告都应放在技能仓库以外的私有工作目录。

```sh
python scripts/reconcile.py --wos ../private/records.txt --openalex ../private/works.json --zotero ../private/library.json --out ../private/review.json
```

限定 WoS 时省略其他两个来源。每种参数均可重复传入多个文件，至少提供一份有结果的 WoS 或 OpenAlex 导出。输出父目录应已存在，文件不能已存在。

| 参数 | 输入格式 | 主要用途 |
| --- | --- | --- |
| `--wos` | UTF-8 的 WoS Plain Text，记录由 PT 开始、ER 结束 | 读取 TI、PY、DI。需要引文时导出含 CR 的完整记录与参考文献 |
| `--openalex` | 单个 work、work 数组或含 results 的 JSON | 用 id 和 referenced_works 确认集合内的直接引用 |
| `--zotero` | Zotero 导出的 CSL JSON 数组 | 本地比对 DOI、题名与年份。不要把完整馆藏发给外部服务 |

## 解读报告

- `search_rows` 是实际输入的检索记录数。`candidate_groups` 是按 DOI 分组后的候选数。缺 DOI 时每条独立保留。来源标签的三部分分别为来源名、该来源文件序号和文件内记录号，序号从 1 开始。
- `review` 标明缺项、跨版本、年份差异、题名冲突和库内重复等情况。`possible_versions` 只提示归一化后同名的候选。化学式、标点和大小写可能区分不同物质，核对前保留原文。
- `library_doi_hits` 统计库内同 DOI 条目。`library_other_title_hits` 统计同名但无法按 DOI 归并的库内候选。没有提供馆藏时，零次匹配不能推断为新文献。
- `direct_citations` 中 citing 指向 cited。WoS 只解析 CR 明列的 DOI，OpenAlex 只连接输入集中可唯一解析的 work ID。重复边合并来源，不包含自环、库外记录或间接关系。`rows_without_reference_field` 帮助辨认未导出参考文献的记录。
- 结果用于筛查。复杂 DOI、截断或分行的参考文献可能漏配。缺边、争议关系及版本冲突应回原始记录手工核实。输出仍含检索题名和匹配统计，不要直接公开。

可用 `python -B scripts/test_reconcile.py` 运行离线回归测试。
