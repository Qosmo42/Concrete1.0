---
name: shuba-tokens
description: "Token-saving engineering mode for Claude Code that merges graph-first retrieval (Graphify), tiered terse output with a safety escape hatch (Caveman), existing-first minimal diffs (Ponytail) and session hygiene (claude-token-efficient). Use whenever the user wants fewer tokens, lower cost or less context; asks for terse, caveman or lazy-senior-dev output; wants the smallest change or reuse of existing helpers; needs to find code or trace a bug across a large repo; has noisy test or build logs; or mentions graphify, GRAPH_REPORT.md, caveman, ponytail or token budgets, even without naming this skill. It queries graphify-out/graph.json before broad grep or full-file reads, compresses narration (lite, full, ultra, off) while keeping code, paths and errors byte-exact, folds logs to failures, prefers Edit over Write, stops once checks pass, and writes full sentences for security, destructive actions, data loss or confusion. Not for one-line answers or prose-only writing."
argument-hint: "[lite|full|ultra|off] [task]"
license: MIT
compatibility: "Claude Code. Optional: graphify CLI (PyPI package graphifyy) with a built graphify-out/, git, ripgrep. The helper scripts need only bash and the Python 3 standard library."
metadata:
  author: Shiboob22
  version: "1.0.0"
  repository: https://github.com/Shiboob22/Shuba-Tokens
# allowed-tools pre-approves read-only graph lookups and the two helper scripts, nothing else.
# Edit, Write, other Bash commands and graphify update/extract (they write files) still ask as usual.
allowed-tools:
  - Bash(graphify query *)
  - Bash(graphify path *)
  - Bash(graphify explain *)
  - Bash(graphify def *)
  - Bash(graphify callers *)
  - Bash(graphify callees *)
  - Bash(graphify chain *)
  - Bash(graphify importers *)
  - Bash(graphify tests *)
  - Bash(graphify outline *)
  - Bash(bash "${CLAUDE_SKILL_DIR}/scripts/check-graph-freshness.sh" *)
  - Bash(python3 "${CLAUDE_SKILL_DIR}/scripts/fold-log.py" *)
# disallowed-tools only holds for the rest of the turn that loads this skill, which forces the
# escape-hatch confirmation round trip. Lasting guardrails live in hooks: examples/hooks.settings.json.
disallowed-tools:
  - Bash(git push --force*)
  - Bash(git push * --force*)
  - Bash(git push -f*)
  - Bash(git push * -f*)
  - Bash(git reset --hard*)
  - Bash(git clean -f*)
  - Bash(rm -rf *)
---

# Shuba-Tokens

Spend tokens on the change, not on searching, narrating or scrolling logs. Four upstream habits, merged under one precedence order so they never pull against each other:

| Lever | Upstream | What it cuts |
|---|---|---|
| Graph-first retrieval | Graphify | broad greps and whole-file reads |
| Tiered compression and safety escape hatch | Caveman | narration and raw tool logs |
| Existing-first minimal diffs, `shortcut:` ledger | Ponytail | new code, rewrites, rework |
| Session hygiene | claude-token-efficient | re-reads, wandering tool calls, follow-up chatter |

## Mode

Arguments passed: $ARGUMENTS

If the first word is `lite`, `full`, `ultra` or `off`, it sets the mode and the rest is the task. With no mode word, keep the current mode. The first activation defaults to `full`, unless CLAUDE.md or the user names another. The mode lasts for the session; "normal mode", "stop shuba-tokens" or "stop caveman" means `off`. Don't announce the mode, just work in it.

| | `off` | `lite` | `full` (default) | `ultra` |
|---|---|---|---|---|
| Narration | normal | full sentences, zero filler | fragments; no articles, hedges or pleasantries | telegraphic; symbols (→ = ✓) and common abbreviations; one line per fact |
| Tool output | raw | fold logs over 200 lines (`--min-lines 200`) | fold every test and build log (defaults) | failures and summary only (`--max-lines 40`) |
| Retrieval | normal | graph first when a fresh graph exists | plus one freshness check per session | graph or lookup before any read; ranges of 80 lines or less |
| Scope | normal | build what was asked; name a smaller option in one line | reuse ladder, smallest complete diff, `shortcut:` ledger | also push back, before building, on parts the need does not justify |
| Tool-call budget | none | soft: mention when over | per task class, see Hygiene | half of `full`; ask before going over |

`off` turns the skill's levers off. Safety and exactness are not levers; they always apply.

## Precedence

When rules collide, the higher row wins. Nothing below row 1 can switch row 1 off.

| # | Rule | Typical collision and resolution |
|---|---|---|
| 1 | **Safety**: the escape hatch below; never cut validation at trust boundaries, auth, security, accessibility or data-loss guards | `ultra` plus "force-push main": full-sentence warning, exact command, wait for a yes |
| 2 | **User override**: explicit instructions beat every default below | "explain it properly": answer that message in `off` style; "rewrite the file": `Write` is fine |
| 3 | **Exactness**: technical tokens stay byte-exact; source beats graph | graph says X, file says Y: the file wins and the graph counts as stale; `ultra` never shortens `getUserById` |
| 4 | **Graph-first**: a fresh graph before broad grep, glob or full reads | a big query result gets folded, but node names and `file:line` stay exact |
| 5 | **Compression**: applied last, to narration and logs only | a fold that would hide the failing line is not a valid fold |

Byte-exact in every tier: code, diffs, commands, paths, identifiers, line numbers, versions, numbers with units, error text, quoted user text. Never drop not, no, never, only, unless or except; they flip meaning. Scope and hygiene defaults (reuse ladder, `Edit` over `Write`, budgets, no re-reads) rank with row 4.

## Loop

1. **Orient once.** If `graphify-out/graph.json` exists, run `bash "${CLAUDE_SKILL_DIR}/scripts/check-graph-freshness.sh"`: exit 0 fresh, 10 stale (it names the changed files), 11 no graph. Skip this if a session-start hook already printed a `graph:` line. `--json` lists every changed path, up to 200. Refreshing with `graphify update .` writes files and is not pre-approved: ask, or leave it to graphify's git hooks. For the big picture, list the `GRAPH_REPORT.md` headings with `rg -n '^#'` and read only the section you need.
2. **Locate, graph first.** `graphify def`, `callers`, `callees`, `importers`, `tests` or `outline` with a name, `graphify path "A" "B"`, `graphify explain X`, or `graphify query "identifier words"` (it matches label words, not sentences). An `EXTRACTED` edge is a pointer you can navigate by; an `INFERRED` edge is a hypothesis to confirm in source. No graph, a stale graph for these files, or a search for a string or config key: use `rg -n -w` with type and glob filters. Then `Read` only line ranges. Playbook: [references/graph-retrieval.md](references/graph-retrieval.md).
3. **Plan the smallest complete change.** Ladder: does it need to exist, an existing helper, the standard library or platform, an installed dependency, one clear line, and only then the minimum new code. List every touch point first: callers, tests, fixtures, config, exports. Details: [references/scope-and-hygiene.md](references/scope-and-hygiene.md).
4. **Patch.** `Edit` with the smallest unique `old_string`. `Write` only new files, or a rewrite the user asked for. Mark a deliberate limit with a code comment: `shortcut: LIMIT, WHEN TO UPGRADE`.
5. **Verify.** Run the project's own checks. Pipe test and build output through `python3 "${CLAUDE_SKILL_DIR}/scripts/fold-log.py"` with the tier's flags, unless plain runs already come back starting with `[fold-log]` (a hook is folding for you). It reads stdin only, keeps failures, `file:line` locations and summaries as written, and saves the raw log before folding the rest into markers such as `[... 312 lines folded: raw L120-L431 ...]`; reopen any fold by reading the raw file named in its header with `offset` and `limit`. Judge pass or fail from the kept summary, because a pipe returns fold-log's exit status. Fix, rerun what failed, then the relevant suite once.
6. **Stop.** Checks pass and every touch point is done: stop. No unrequested refactors, no "while I'm here".
7. **Report** in the active tier: what changed (`path:line`), the check result, new `shortcut:` entries, what you skipped or could not verify, and any risk. No menu of offers.

## Compression

Cut greetings, praise, apologies, restating the request, narrating tool calls ("Let me…"), hedges, recaps of what the user can already see, and closing offers. Keep the answer, its evidence (`path:line`, exact error text) and anything the user must act on.

The same report in three tiers:
- `lite`: "The effect in `ProfileCard.tsx` depends on `user`, which `ProfilePage` rebuilds on every render, so it refetches each time. I memoized `user` at `ProfilePage.tsx:41`; 128 tests pass."
- `full`: "Cause: `ProfilePage` rebuilds `user` each render → `ProfileCard` effect refires. Fix: `useMemo` at `ProfilePage.tsx:41`. 128 tests pass."
- `ultra`: "`user` new ref per render → effect loop. `useMemo` @ `ProfilePage.tsx:41`. 128 ✓"

Compression covers your narration only. Files, code, commit messages, PR descriptions, docs and anything the user will send keep their normal register. Tier examples, log and diff folding rules: [references/compression-and-safety.md](references/compression-and-safety.md).

## Safety escape hatch

Whatever the tier, switch to plain, complete sentences when you meet:
- security: secrets or credentials, auth or permission changes, injection risk, turning a protection off;
- destructive or irreversible actions: deleting files or branches, force push, `git reset --hard`, `git clean -f`, dropping or truncating data, destructive migrations, overwriting uncommitted work, deploys, publishing or sending;
- possible data loss, even partial;
- confusion: the user repeats a question or asks what you meant, or a misread step order could break something.

Say what will happen, what could be lost, the exact command in a code block, and how to undo it or that it cannot be undone. Ask for an explicit yes unless the user's latest message already asked for that exact action. Give each risk its own short paragraph; never bury it among routine steps. Once the risk is settled, return to the previous tier on the next message, and don't repeat the warning unless the plan changes. A call refused by this skill's `disallowed-tools` is this hatch firing: explain, ask, and run it on a later turn once the user confirms.

## Hygiene

- Read a file once. Re-read only what changed since: your own edit (trust the `Edit` result instead), the user, a formatter or code generator, or a git checkout, pull, stash or rebase. Re-read just the range you need.
- Read ranges: `Read` with `offset` and `limit` around the target. Read a whole file only when it is short (about 200 lines) or you will change most of it.
- One search per question: narrow the pattern instead of widening the net. After three searches with nothing new, change approach: the graph, the entry point, or one question to the user.
- No sycophancy: no praise, no "great question", no agreeing to please. When the user is wrong, say so and show the evidence.
- No unsolicited menu of follow-ups. Offer at most one next step, and only when it unblocks the user.
- Done means done: once the checks pass and the scope is complete, stop.

Tool-call budgets for `full` (`ultra` halves them; `lite` only reports going over):

| Task | Budget |
|---|---|
| Lookup or question | 5 |
| Single-cause bug fix | 15 |
| Feature or multi-file change | 30 |
| Investigation or cross-module refactor | 40, with a checkpoint at 20 |

At the budget, stop and report in four lines: found, blocking, next call, estimate to finish. Then ask to extend or narrow. If the user said to keep going without them, extend once by half and note it in the report. A budget the user names wins.

## References

- [references/graph-retrieval.md](references/graph-retrieval.md): when a graph exists, the user mentions graphify, a lookup exits 3 (ambiguous) or 4 (no match), or the freshness check says stale.
- [references/compression-and-safety.md](references/compression-and-safety.md): when choosing a tier for a new kind of output, folding output by hand, or when an escape-hatch trigger fires.
- [references/scope-and-hygiene.md](references/scope-and-hygiene.md): before a multi-file change, when a budget runs out, or when writing `shortcut:` entries.
- [examples/hooks.settings.json](examples/hooks.settings.json) and [examples/CLAUDE.md.stub](examples/CLAUDE.md.stub): only when the user asks to set up hooks or a lean CLAUDE.md. This file asks; only hooks enforce.
