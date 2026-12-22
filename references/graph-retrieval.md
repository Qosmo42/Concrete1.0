# Graph retrieval playbook

How to find code with a Graphify graph first, and with targeted ripgrep plus line-range reads when the graph can't answer.

Contents: 1. When the graph pays off · 2. Freshness · 3. GRAPH_REPORT.md · 4. Query playbook · 5. Confidence handling · 6. Reading graph.json without the CLI · 7. Fallback: rg and line ranges · 8. Budget

## 1. When the graph pays off

Use it for questions that cross files: who calls this, how does A reach B, what breaks if this changes, which tests cover it, where a concept lives in an unfamiliar repo. One lookup replaces a grep followed by several speculative reads.

Skip it when:
- an error message or stack trace already names `file:line`: read that range directly;
- you are searching for a literal string, log message, config key or CSS class: `rg` is exact and cheap;
- the repo is small enough that one `rg -l` answers the question;
- the freshness check lists the file you care about as changed: read source.

## 2. Freshness

`$SKILL_DIR` below stands for this skill's folder; SKILL.md shows the full path. Use the full path so the pre-approval in `allowed-tools` matches.

```bash
bash "$SKILL_DIR/scripts/check-graph-freshness.sh"          # one text line
bash "$SKILL_DIR/scripts/check-graph-freshness.sh" --json   # full changed list, up to 200 paths
```

| Exit | Meaning | Do |
|---|---|---|
| 0 | fresh | query the graph |
| 10 | stale; the line names the changed files | use the graph for unchanged areas; read source for listed files |
| 11 | no graph | skip to section 7 |
| 12 | error | treat as no graph and mention it once |

How it decides: if `graphify-out/graph.json` is committed and unmodified, it lists everything changed since that commit; otherwise it lists tracked and untracked (not ignored) files newer than the graph file. Without git it compares file times directly. It ignores the graph's own folder, logs and lockfiles.

Refreshing: `graphify update .` re-extracts code locally, with no model call, but it writes into `graphify-out/`, so it is not pre-approved. Run it, or ask to, only when the stale files sit in the area you are working on. If the project uses `graphify hook install`, the graph rebuilds after each commit, checkout, merge and rebase on its own, so a stale result usually means uncommitted work: your own edits, which you already know.

Your own edits make the graph stale for those files. Trust what you just wrote over the graph.

## 3. GRAPH_REPORT.md

The report summarizes the graph: central concepts, communities (subsystems), surprising connections, suggested questions. It is an index, not the code. Read it in pieces:

```bash
rg -n '^#' graphify-out/GRAPH_REPORT.md      # map the sections and their line numbers
```

Then `Read` the one section you need with `offset` and `limit`. Read it once per session; it does not change while you work.

## 4. Query playbook

The CLI matches label words, not sentences. Pass identifiers as they appear in the code (`refreshToken`, `SessionStore`), not prose. All of these accept `--graph PATH` when the graph lives elsewhere.

| Question | Command | Notes |
|---|---|---|
| Where is X defined? | `graphify def X` | the cheapest lookup |
| Who calls X? | `graphify callers X --depth 2` | raise `--depth` only if the first answer is too shallow |
| What does X call? | `graphify callees X` | |
| How does A reach B? | `graphify path "A" "B"` or `graphify chain A B` | `path` follows edge direction; add `--undirected` when it finds nothing |
| What surrounds X? | `graphify explain X` | the 20 most connected neighbours; `--all` lists everything and costs more |
| Which tests cover X? | `graphify tests X` | |
| What is in this file? | `graphify outline path/to/file` | cheaper than reading the file to learn its shape |
| Who imports this module? | `graphify importers path/or/module` | |
| Open question about a concept | `graphify query "token refresh retry" --budget 1500` | `--seed NAME` starts from a known node; `--dfs` goes deep instead of wide |

Exit codes for `query`, `path`, `explain` and the lookups: 0 answer, 3 the name matches several nodes (the candidates are printed: pick one, don't guess), 4 nothing matches (try the exact identifier, a shorter word, or fall back to section 7).

Inside an assistant, `/graphify query`, `/graphify path` and `/graphify explain` do the same through graphify's own skill. Prefer the CLI when it is installed: it loads no extra instructions.

## 5. Confidence handling

Graphify labels every edge `EXTRACTED` or `INFERRED`.

- `EXTRACTED`: found directly in the source, for example an import or a call in the syntax tree. Navigate by it. Still read the target lines before you edit or quote them, because exactness outranks the graph.
- `INFERRED`: derived from weaker evidence. It may come from static heuristics, not only from a model. Treat it as a hypothesis: confirm it with a line-range read or `rg -n -w NAME FILE` before relying on it. If you report it unconfirmed, say it is inferred.
- A path is only as strong as its weakest hop. One `INFERRED` hop makes the whole path inferred.
- When graph and source disagree, source wins. Note the file as stale, never change code to match the graph.
- Missing from the graph does not mean missing from the code. Dynamic dispatch, reflection, dependency injection containers, string-keyed registries, generated code and config-driven wiring are often absent. If the graph has no callers for something that must be called, search with `rg`.

## 6. Reading graph.json without the CLI

If `graphify-out/graph.json` exists but the `graphify` command is missing (a teammate committed the graph), query the JSON with a one-off script. Never `Read` graph.json itself: it can run to megabytes.

The file follows NetworkX node-link conventions: a `nodes` array and a `links` array (some readers also accept `edges`). Node fields vary by release; expect an `id`, a `label` and usually `source_file`. Print what is there instead of assuming field names:

```bash
python3 - refreshToken <<'PY'
import json, sys
g = json.load(open("graphify-out/graph.json"))
want = sys.argv[1].lower()
hits = {n["id"] for n in g.get("nodes", []) if want in str(n.get("label", n.get("id", ""))).lower()}
for n in g.get("nodes", []):
    if n["id"] in hits:
        print({k: v for k, v in n.items() if k in ("id", "label") or any(s in k for s in ("source", "file", "line", "location"))})
for e in g.get("links", g.get("edges", [])):
    if e.get("source") in hits or e.get("target") in hits:
        print(e.get("source"), "->", e.get("target"), {k: v for k, v in e.items() if k not in ("source", "target")})
PY
```

Cap the output (pipe through `head -40`) if the name is common.

## 7. Fallback: rg and line ranges

When there is no graph, the graph is stale for the files in question, or the question is about strings:

1. Search narrow first: exact identifier, whole word, file type, excluded build folders.
   ```bash
   rg -n -w getUserById --type ts -g '!**/dist/**'
   ```
2. Unsure where it lives? List files before reading matches: `rg -l -w getUserById | head -20`.
3. Cap noisy searches: `-m 3` (at most 3 matches per file), `--max-columns 200` (skips minified lines).
4. Definitions: `rg -n "(def|function|class|const|let|var|fn|func|type|interface) +getUserById\b"`.
5. Then read ranges: `Read` with `offset` about 30 lines above the hit and `limit` about 60. Widen only if the function continues past the range.
6. Use Glob to find files by name (`**/auth*.ts`), never to dump a tree.

Claude Code's Grep tool is ripgrep underneath: `output_mode: files_with_matches` and `head_limit` give the same economy as `-l` and `head`.

Avoid: `grep -r` through `node_modules`, `cat` on whole files, `find .` listings of large trees, rerunning a search you already ran, and widening a pattern that found nothing instead of rethinking it.

## 8. Budget

Orientation should cost about three calls (freshness check, one or two lookups) before the first targeted read. If three lookups in a row return nothing new, stop querying: read the entry point, or ask the user one question.
