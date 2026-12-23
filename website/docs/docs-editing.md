/docs/editing/
Editing by task
Find the code behind a change, follow JSX handlers and keep related source in a bounded context.

```sh
codeatlas edit "allow changing the shopping cart quantity"
codeatlas edit "add checkout validation" --tokens 1200 --session checkout
```

The edit command is read-only with respect to source files. It ranks the task, resolves related imports through re-exports, collects declarations, imports, callers and uses of returned values, and looks for adjacent barrels, types, tests and component or route registries. A `possible` header marks a predicted companion. Verify these suggestions before editing. The default edit budget starts at 900 cl100k_base tokens. For a single focus file, it falls toward 360 as more selected lines overlap with earlier responses. Use `--tokens` to set a fixed ceiling. Use `--pick 2` for an alternative.

In 0.5.0, try `codeatlas edit "make order selection accessible"`. Task ranking uses nearby directory names to distinguish similar modules such as `orders/index.tsx` and `cart/index.tsx`. For supported UI requests, the index records JSX controls and ranks the files that implement the behavior. It looks for event bindings, related inputs and filtering callbacks, and follows simple prop forwarding across imports and named re-exports. It reserves space for different requested controls before adding alternatives. A different request in the same session can restore a previously shown handler.

These are static heuristics. Spread props, computed bindings and runtime wrappers can hide relationships. A `// Partial results` warning indicates missing roles or truncated blocks when the budget allows a warning. Verify surrounding code even when no warning appears. The first update rebuilds older indexes automatically.

For requests such as `codeatlas edit "cart panel and invoice panel actions"`, CodeAtlas looks for up to four distinct JSX views. When it can identify multiple views, it reserves space for each one. Short views can fit in full. Longer views contribute complete syntax blocks, including handlers and JSX controls. Follow-ups can repeat a small amount of surrounding syntax to keep a changed tag or method readable. A coverage heuristic flags missing high-priority blocks with `// Partial results` when space permits. If the views are ambiguous or the budget cannot accommodate a block from each file, the regular reference search is available as a fallback.


## Multi-file work

```sh
codeatlas "refactor useSession across consumers"
codeatlas "fix useSession" --session issue-12
codeatlas refs src/hooks/useSession.ts useSession
codeatlas changes
codeatlas changes origin/main
```

Descriptions select lookup, fix or refactor. Use `--intent` to override. Lookup keeps the fast index path. Fix and refactor use the TypeScript language service for a matched symbol, with wider consumer windows for refactors. Names such as `useSession` guide ranking. The source headers show the actual line ranges. A limited budget may omit uses. `--compact` also drops confident lookup hints. The `--depth` setting applies to lookup expansion.

The language service follows the indexed import targets, including local aliases and re-exports. It runs on demand and is invalidated on index changes. It does not load external library declarations or plugins. Dynamic runtime references can be missed. `refs` distinguishes import, re-export and use lines. Use `--line` to choose between declarations with the same name.

For successive fix and refactor queries, reuse a unique `--session` value to suppress previously returned unchanged lines. CodeAtlas stores up to 8,000 fingerprints per session in the local cache. With `edit --auto-daemon`, the CLI automatically uses `CODEX_THREAD_ID` when available. An explicit `--session` takes precedence. Run plain `edit` without either flag for a full response, for example after context compaction. Use a fresh session value for an unrelated conversation.

Editing sessions fingerprint each line with its neighbors. An insertion can shift a block without causing the entire block to reappear. Changed lines and adjacent boundaries in the selected ranges become eligible again. Repeated windows also use their position. Ordinary `brief` sessions invalidate the entire file on change.

For natural-language edits, CodeAtlas gives a 25% ranking bonus to previously returned files whose contents have since changed among the first ten candidates. This includes changes from other processes. Explicit paths, identifiers and numbered selections keep their priority. Repeat queries require stronger matches before including speculative alternatives. The session cache contains hashed file identifiers, request hashes, content hashes and line fingerprints. It does not store raw code in the session file.

`changes` compares the working tree with HEAD or the given commit. It includes staged and unstaged edits and untracked indexed files. It reports changed ranges, overlapping symbols and transitive importers in the current file graph. Deleted symbols and broken imports may have no remaining edges. This file-level estimate is separate from TypeScript references.
