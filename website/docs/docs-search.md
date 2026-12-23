/docs/search/
Search and dependencies
Choose a search mode and follow imports, callers and re-exports across a JS or TS codebase.

| Mode | Use it for | How it works |
| --- | --- | --- |
| `auto` | Everyday CLI and MCP queries | Uses task search for phrases and symbol search for single words or paths |
| `symbol` | Known names and paths | Matches declarations, paths, exports and imports |
| `task` | Descriptions of changes | Uses weighted BM25 over names, code and comments with path boosts, English and Russian concepts and import graph evidence |
| `semantic` | Questions phrased differently from the code | Compares local embeddings using cosine similarity |
| `hybrid` | Combining semantic and keyword matches | Combines BM25, import graph and E5 rankings with weighted reciprocal rank fusion, then reranks by identifier matches |

`search` returns ranked candidates. For task and vector queries, adaptive context can expand a nested callback to its enclosing function or short React hook. It skips long imported definitions with weak query overlap and compares the token cost of separate sections with a whole small file including location headers. `--no-adaptive` disables these decisions. Symbol queries include matching declarations and fall back to matching files when there are no declarations. Task search needs shared terms or known synonyms. Vector search can return a nearest match even when similarity is low.

## Context and dependencies

- `context --depth 0` keeps the original matches. The default depth of 1 adds directly referenced definitions. A depth of 2 follows one more level. Named re-exports and wildcard re-exports do not consume symbol depth. Aliases appear in headers such as `// basket.ts:4 (as useCart)`.
- Adaptive context skips overlapping ranges and combines neighboring declarations separated only by whitespace when they fit. For long sections, it can show the declaration line and a window around the best matching line. The first section may be truncated. Use `--no-adaptive` or `adaptive: false` to disable merging and focused windows.
- `dependencies` traverses local imports breadth-first. It returns each file once with its shortest distance, counting barrel files such as index.ts. By default it follows all levels. Cycles never bring the starting file back into the results.
- `impact` lists direct and transitive importers. It estimates impact at the file level.
- Budgets use cl100k_base. Other tokenizers may produce different counts.

[Build optional local semantic search](/docs/extensions/).
