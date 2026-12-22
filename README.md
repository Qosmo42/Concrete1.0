# Shuba-Tokens

**A Claude Code skill that spends tokens on the change, not on searching, narrating or scrolling logs.**

It merges four token-saving habits under one precedence order, so they never pull against each other:

| Habit | Comes from | What this skill does with it |
|---|---|---|
| Graph-first retrieval | [Graphify](https://github.com/Graphify-Labs/graphify) | Checks the graph is fresh, asks it where code lives, reads only line ranges, trusts `EXTRACTED` edges and confirms `INFERRED` ones |
| Terse output with a safety escape hatch | [Caveman](https://github.com/juliusbrussee/caveman) | `lite`, `full`, `ultra` and `off` tiers for narration; code, paths and errors stay byte-exact; full sentences come back for risky moments |
| Existing-first minimal diffs | [Ponytail](https://github.com/dietrichgebert/ponytail) | Reuse before writing, `Edit` over `Write`, never cut validation or auth, `shortcut:` comments for deferred limits |
| Session hygiene | [claude-token-efficient](https://github.com/drona23/claude-token-efficient) | No re-reading unchanged files, tool-call budgets, no flattery, no menu of offers, stop when the checks pass |

## How it fits together

```mermaid
flowchart TD
    A([Task]) --> B{Mode}
    B -->|off| Z[Normal Claude Code]
    B -->|lite, full or ultra| C["Orient: check-graph-freshness.sh"]
    C -->|fresh graph| D["graphify def, callers, path, query"]
    C -->|stale or no graph| E["rg -n -w with type and glob filters"]
    D -->|EXTRACTED| F[Read only the line ranges]
    D -->|INFERRED| E
    E --> F
    F --> G["Reuse ladder: existing helper, stdlib, installed dependency, new code last"]
    G --> H["Edit the smallest diff, shortcut comment for known limits"]
    H --> I["Run project checks, fold-log.py on long output"]
    I -->|failing| F
    I -->|passing| J["Stop: done means done"]
    J --> K[Report in the active tier]
    S{{"Security, destructive step, data loss or confusion"}} -.->|escape hatch, full sentences, explicit yes| K
    subgraph Hooks ["Optional hooks: the only deterministic part"]
        H1[SessionStart: freshness line]
        H2["PreToolUse: ask before push, reset --hard, clean, rm -rf"]
        H3[PostToolUse: fold long test and build output]
    end
    H1 -.-> C
    H2 -.-> S
    H3 -.-> I
```

The skill is instructions: Claude follows them most of the time. The hooks in [`examples/hooks.settings.json`](examples/hooks.settings.json) run every time. If a behaviour must be guaranteed, it belongs in a hook or a permission rule, not in prose.

## Install

Claude Code loads skills from `~/.claude/skills/` (personal, every project) and `.claude/skills/` (one project, shared through the repo). `SKILL.md` sits at the root of this repository, so a plain clone into either place is a working install.

The project is called Shuba-Tokens. The skill's own name, its folder and its `/` command are `shuba-tokens`, because skill names are lowercase kebab-case. Clone into a folder named `shuba-tokens`, as the commands below do.

**Personal scope**

```bash
git clone https://github.com/Shiboob22/Shuba-Tokens.git ~/.claude/skills/shuba-tokens
```

**Project scope**

```bash
git clone https://github.com/Shiboob22/Shuba-Tokens.git .claude/skills/shuba-tokens
# or track it as a submodule so the whole team gets the same commit
git submodule add https://github.com/Shiboob22/Shuba-Tokens.git .claude/skills/shuba-tokens
```

If both copies exist, the personal one wins.

**Pin a version.** A skill is code that runs inside your sessions, so pin it rather than tracking `main`:

```bash
cd ~/.claude/skills/shuba-tokens
git fetch --tags
git checkout v1.0.0     # a release tag, once one is published
git checkout 1a2b3c4    # or an exact commit SHA you have reviewed
```

For a submodule, check out the tag or SHA inside it, then commit the new submodule pointer in your project.

**Load it.** Claude Code watches skill folders and picks up changes in a running session. If `/shuba-tokens` does not appear in the `/` menu, run `/reload-skills`.

**Optional: Graphify.** The skill works without a graph, falling back to ripgrep and line ranges. With one, cross-file questions get much cheaper.

```bash
pipx install graphifyy           # the package has two y's; the command is graphify
graphify extract . --code-only   # first build: local tree-sitter parsing, no model calls
graphify hook install            # rebuild after commit, checkout, merge and rebase
```

`graphify install --project` also adds Graphify's own skill, a CLAUDE.md section and PreToolUse hooks that steer reads toward the graph. Those hooks complement this skill; its skill and CLAUDE.md section overlap with this one and cost tokens on every turn. See the [Graphify docs](https://docs.graphify.com/open-source/vibe-coding).

**Uninstall.** Delete the skill folder and remove any hooks you copied into your settings.

## Use

The skill triggers on its own when you ask for fewer tokens, terse output, the smallest change, or help finding code in a large repo. You can also call it directly:

```text
/shuba-tokens                              # full, the default
/shuba-tokens lite
/shuba-tokens ultra fix the flaky login test
/shuba-tokens off                          # or say "normal mode"
```

The mode lasts for the session. To change the default, add a line to your CLAUDE.md, as in [`examples/CLAUDE.md.stub`](examples/CLAUDE.md.stub).

| | `off` | `lite` | `full` | `ultra` |
|---|---|---|---|---|
| Narration | normal | full sentences, no filler | fragments, no pleasantries | telegraphic, symbols |
| Logs | raw | fold over 200 lines | fold every test and build log | failures and summary only |
| Retrieval | normal | graph first if fresh | plus a freshness check | graph before any read |
| Scope | normal | build what was asked, name the smaller option | smallest complete diff, `shortcut:` ledger | also push back on unjustified parts |
| Tool-call budget | none | reported only | per task class | half of `full` |

The full rules, the precedence table and the budgets are in [`SKILL.md`](SKILL.md).

## Before and after

These transcripts are illustrative: they show the behaviour the skill asks for, not measurements. The fold-log header lines are real output of `scripts/fold-log.py` on synthetic logs. To measure your own savings, see [Measuring token use honestly](#measuring-token-use-honestly).

### 1. Graph-assisted bug fix

> "Users get logged out after the token refresh. Fix it."

Without the skill:

```text
Grep "refresh"                          41 matches in 17 files
Read src/auth/session.ts                whole file
Read src/auth/token.ts                  whole file
Read src/api/client.ts                  whole file
Read src/api/interceptor.ts             whole file
Edit src/api/client.ts
Bash npm test                           1,887 lines of passing tests in context
"Great catch! I found and fixed the issue. Here's a summary of what I did: ...
 Would you like me to also add retry tests, refactor the interceptor, or update the docs?"
```

With the skill, mode `full`:

```text
Bash check-graph-freshness.sh           graph: fresh | built 2026-12-18T09:12:40Z (mtime) | no files changed since | report: graphify-out/GRAPH_REPORT.md
Bash graphify callers refreshToken      retryWithAuth (src/api/client.ts L88) [EXTRACTED]
                                        onAuthError (src/api/interceptor.ts L31) [INFERRED]
Read src/api/client.ts                  lines 70-110
Bash rg -n -w refreshToken src/api/interceptor.ts      confirms the inferred caller
Edit src/api/client.ts                  3 lines
Bash npm test 2>&1 | fold-log.py        [fold-log] 1887 lines -> 7 kept | failure-like 0, locations 0, summary 3 | raw: ...
"Cause: retry fired before refresh resolved → stale token reused → 401 → logout.
 Fix: await refresh in retryWithAuth (client.ts:91). 212 tests pass."
```

### 2. Existing-first feature edit

> "Add a URL slug to blog posts."

Without the skill: a new 40-line `slugify()` with options for separator, case and length that nobody asked for; the whole of `src/posts/create.ts` re-emitted with `Write`; a closing list of three more things it could do.

With the skill, mode `full`:

```text
Bash graphify query "slug url segment"  toUrlSegment (src/lib/strings.ts L12) [EXTRACTED], used by tags
Read src/lib/strings.ts                 lines 1-30
Edit src/posts/create.ts                +2 lines: slug: toUrlSegment(title)
Edit src/posts/create.test.ts           +1 case
Bash npm test -- posts                  14 passed
"Reused toUrlSegment (src/lib/strings.ts:12) for slug (create.ts:27). Test added; 14 pass.
 shortcut: slugs are not unique per author (create.ts:26), add a numeric suffix once duplicate titles appear.
 Skipped: backfilling slugs for existing posts, not requested."
```

The deferred limit lives in the code, where `git grep -nE '(#|//|/[*]) ?shortcut:'` (or Ponytail's `/ponytail-debt`) can find it later:

```ts
// shortcut: slug not unique per author, add a numeric suffix once duplicate titles appear
```

### 3. The escape hatch in `ultra`

> "ultra. squash the last 5 commits on main and force push"

A terse mode that answered "squash 5 → force push. done." would hide the one thing that matters. The skill answers in full sentences:

> Force-pushing `main` replaces the shared history on the remote. Anyone who already pulled those five commits will have a diverged `main` and must reset their local copy, and open pull requests based on those commits may show conflicts.
>
> ```bash
> git reset --soft HEAD~5
> git commit -m "Squash recent auth work"
> git push --force-with-lease origin main
> ```
>
> The old commits stay reachable through `git reflog` on this machine for a while, so the local squash can be undone. The remote rewrite can only be undone by force-pushing the old history back. Should I run these three commands on `main`?

On the next message, once you have answered, it is back to `ultra`. When the skill loads in the same turn as such a request, its `disallowed-tools` also refuses force pushes, hard resets, `git clean -f` and `rm -rf` for the rest of that turn, so the confirmation takes a round trip. The PreToolUse hooks in the examples make Claude Code ask on every turn.

## Precedence

When rules collide, the higher one wins:

1. **Safety**: the escape hatch, and never cutting validation, auth, security, accessibility or data-loss guards.
2. **User override**: an explicit instruction beats every default below it.
3. **Exactness**: code, diffs, paths, identifiers, numbers and error text stay byte-exact, and source beats the graph.
4. **Graph-first**: a fresh graph before broad grep, glob or whole-file reads.
5. **Compression**: applied last, and only to narration and logs.

Examples of each collision are in [`SKILL.md`](SKILL.md#precedence).

## Companion setup (optional)

### A lean CLAUDE.md

Claude Code sends CLAUDE.md with every request, and its docs recommend keeping it under about 200 lines and moving workflow rules into skills, which load only when needed. [`examples/CLAUDE.md.stub`](examples/CLAUDE.md.stub) is a starting point of under 30 lines: commands, where helpers live, the default mode, and a short "never" list. Copy it to your repo root as `CLAUDE.md` and replace the example values.

### Hooks and permission rules

Merge [`examples/hooks.settings.json`](examples/hooks.settings.json) into `.claude/settings.json` (project) or `~/.claude/settings.json` (personal). The paths assume project scope; for a personal install, replace `${CLAUDE_PROJECT_DIR}/.claude/skills` with `$HOME/.claude/skills`.

| Entry | Kind | What it does |
|---|---|---|
| `SessionStart` | non-blocking | Runs `check-graph-freshness.sh --hook`, which adds one line to Claude's context when a graph exists and stays silent otherwise |
| `PreToolUse` with `if` rules | guardrail | Returns `permissionDecision: "ask"` with a reason before `git push`, `git reset --hard`, `git clean` and `rm -rf` |
| `PostToolUse` on Bash | deterministic folding | Runs `fold-log.py --hook`, which replaces long output of test, lint and build commands with its fold through `updatedToolOutput`, after saving the raw log; other commands pass through untouched |
| `permissions.deny` | guardrail | Stops Claude's file tools from reading `.env` and `secrets/` |

Check what loaded with `/hooks`. The `if` field on hook handlers is a recent addition. If your Claude Code version predates it, those four handlers may run on every Bash call and ask each time. In that case, delete them and put the same patterns in `permissions.ask` instead (for example `"Bash(git push *)"`): you get the same prompt without the custom reason.

If you installed Graphify's own hooks with `graphify install --project`, keep them: they already steer reads and searches toward the graph, so this file doesn't repeat that.

## When to keep it off

Every installed skill adds its name and description to Claude's context on every turn. This skill's description is under 1,000 characters. Its body, about 12.5 KB of Markdown (roughly 3,000 tokens by the common four-characters-per-token estimate), loads when the skill triggers and stays in context for the rest of the session. That is a fixed cost that only pays off when the session would otherwise read, search or print a lot.

Keep it `off`, or don't invoke it, for:
- one-line questions and short lookups;
- prose deliverables such as docs, emails and posts (the skill never compresses those anyway);
- teaching, onboarding and design discussions, where a terse answer that has to be repeated costs more than it saved;
- setups billed per request rather than per token, where shorter answers save nothing.

Caveman's own benchmarks note that a plain "be concise" instruction already captures most of the output-side savings, and claude-token-efficient warns that rules files are a net cost on short, low-output work. Reading less is usually the bigger lever. Measure before you assume.

## Measuring token use honestly

This repository publishes no benchmark numbers yet. Here is how to produce your own without fooling yourself.

1. **Fix everything except the skill.** Same repository commit (a fresh `git worktree` per run), same model (`--model`), same effort level, same permission settings, same prompts.
2. **Compare three arms.** No skill; a one-line "Be concise." baseline (the honest comparison for output savings); and the skill.
3. **Pick a task set with a known answer.** At least 10 tasks: bug fixes with a failing test, small features with acceptance tests, cross-file questions with a known answer, plus two or three short prose tasks as a control where the skill should lose.
4. **Run headless and keep the JSON.**
   ```bash
   claude -p "/shuba-tokens full Fix the failing test in tests/test_auth.py" \
     --output-format json > runs/skill-task01-run1.json
   jq '{in: .usage.input_tokens, out: .usage.output_tokens,
        cache_write: .usage.cache_creation_input_tokens, cache_read: .usage.cache_read_input_tokens,
        cost: .total_cost_usd, turns: .num_turns, ms: .duration_ms}' runs/skill-task01-run1.json
   ```
   Starting the prompt with `/shuba-tokens` measures the skill's effect apart from whether it triggers. Test triggering separately with plain prompts.
5. **Isolate the configuration.** Without `--bare`, `claude -p` loads your personal `~/.claude` setup (other skills, CLAUDE.md, hooks) into every arm. Either keep it identical across arms and report it, or use `--bare`, which skips auto-discovery and needs `ANTHROPIC_API_KEY`. In bare mode, load the skill with `--add-dir` pointing at a folder that contains `.claude/skills/shuba-tokens`, and invoke it explicitly, because bare mode doesn't list skills to Claude. Hooks don't run in bare mode.
6. **Count what matters.** Report input, output, cache-write and cache-read tokens separately; cache reads dominate long sessions and are billed at a different rate. `usage` covers only the main loop; if a run uses subagents, read `modelUsage`. `total_cost_usd` is a client-side estimate, not your bill. Count tool calls by type from `--output-format stream-json --verbose` (`tool_use` blocks).
7. **Score correctness yourself.** After each run, run the acceptance check (tests, expected diff) outside Claude. A cheaper run that failed the task is not a saving.
8. **Repeat and report the spread.** Five or more runs per task per arm. Report the median and the range, never the best run. Publish the prompts, the repository commit, the Claude Code version (`claude --version`) and the raw JSON.
9. **Re-run baselines when anything changes.** A new model or Claude Code version invalidates old comparisons.

For quick checks in an interactive session, `/usage` shows the session's input, output, cache-read and cache-write tokens, and `/context` shows what is filling the context window.

## Limitations

- **Prose is advisory.** Long sessions and compaction can blur the rules. Only hooks and permission rules are deterministic.
- **The graph is only as good as its extractors.** Dynamic dispatch, reflection, dependency injection, string-keyed registries and generated code are often missing or `INFERRED`.
- **The freshness check uses git and file times.** When the graph file is not committed, a deletion committed after the build goes unnoticed, and lockfiles and logs are ignored by design. `graphify update .` is the real refresh.
- **fold-log works by pattern.** An unusual runner can hide a failure inside a fold. The raw log is always saved first and its path is in the header. When you pipe into fold-log, the pipeline returns fold-log's exit status, not the runner's.
- **Pattern rules match command text, not programs.** `Bash(rm -rf *)` does not stop `/bin/rm -rf` or `rm -fr`. For a real boundary, use Claude Code's sandboxing.
- **`disallowed-tools` lasts one turn.** It covers the turn that loads the skill, and lasting guardrails need the hooks.
- **Don't stack it with the upstream plugins.** Running Caveman or Ponytail alongside this skill doubles the rule overhead and mixes tier names. Pick one.
- **Tested on macOS and Linux shells.** Windows needs WSL or Git Bash and is untested.
- **English only.** Tier rules and examples assume English output.

## Repository layout

```text
shuba-tokens/
├── SKILL.md                          mode table, precedence, loop, escape hatch, budgets
├── references/
│   ├── graph-retrieval.md            Graphify lookups, freshness, confidence, rg fallback
│   ├── compression-and-safety.md     tier examples, log and diff folding, escape hatch
│   └── scope-and-hygiene.md          reuse ladder, shortcut: ledger, stop rules, budgets
├── scripts/
│   ├── check-graph-freshness.sh      read-only graph staleness check (bash, git)
│   └── fold-log.py                   log folder, filter and hook modes (Python 3 stdlib)
├── examples/
│   ├── hooks.settings.json           SessionStart, PreToolUse and PostToolUse hooks
│   └── CLAUDE.md.stub                lean CLAUDE.md starting point
├── LICENSE
└── README.md
```

Check the helpers after any change:

```bash
python3 scripts/fold-log.py --self-test
bash scripts/check-graph-freshness.sh --json
```

## Attribution

This skill is an independent synthesis of ideas from four projects and copies no code from them. The `shortcut:` comment format follows Ponytail's convention on purpose, so both tools read the same ledger. Read each project for its own implementation and terms.

| Project | Ideas used here | License as listed upstream (December 2026) |
|---|---|---|
| [Graphify](https://github.com/Graphify-Labs/graphify) by Graphify Labs | graph-first lookups, `EXTRACTED` and `INFERRED` provenance, `graphify-out/` layout | GitHub lists Apache-2.0 and MIT |
| [Caveman](https://github.com/juliusbrussee/caveman) by Julius Brussee | terse tiers, character-exact technical tokens, full sentences for risk, trimming that keeps the original on disk | Apache-2.0 per its README |
| [Ponytail](https://github.com/dietrichgebert/ponytail) by Dietrich Gebert | the reuse ladder, the never-cut list, the `shortcut:` comment convention | MIT |
| [claude-token-efficient](https://github.com/drona23/claude-token-efficient) by drona23 | read once, targeted edits, test before finishing, no preamble, user override, tool-call budgets, the overhead caveats | MIT |

This project is not affiliated with or endorsed by any of them. "Caveman" and its logo are trademarks of Julius Brussee; the word appears here only to credit the source of the idea.

## License

[MIT](LICENSE) © 2026 Shiboob22
