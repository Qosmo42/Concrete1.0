# Scope and hygiene

How to make the smallest complete change, record what you deferred, know when to stop, and keep a session from wasting calls.

Contents: 1. Reuse ladder · 2. Touch points · 3. Edit over Write · 4. Never cut · 5. One check for new logic · 6. The `shortcut:` ledger · 7. Done means done · 8. Re-reads · 9. Tool-call budgets · 10. Talking to the user · 11. User override

## 1. Reuse ladder

Take the first rung that fully works.

1. **Does it need to exist?** Skip features, options and flexibility nobody asked for, and name them in one line of the report ("Skipped: a configurable separator, not requested"). A vague request gets the smallest version that does the core job.
2. **Already in this codebase?** Search before writing:
   - graph: `graphify query "slug url segment" --budget 800`, or `graphify outline src/lib/strings.ts` to see a helper module's contents;
   - ripgrep on the verbs and nouns of the task: `rg -n -w -e slugify -e toSlug -e urlSegment --type ts`;
   - look where helpers usually live: `lib/`, `utils/`, `helpers/`, `common/`, `shared/`, `internal/`.
   Call what you find the way the surrounding code calls it.
3. **Standard library or platform?** `URLSearchParams`, `Intl`, `structuredClone`, `pathlib`, `itertools`, `functools.cache`, Go's `slices` and `strings`. If the project wraps the platform API in a house helper or component, use the house version.
4. **An installed dependency?** Check the manifest first: `package.json`, `pyproject.toml`, `requirements*.txt`, `go.mod`, `Cargo.toml`, `Gemfile`. Never add a dependency for a few lines.
5. **One line a reader understands at a glance?** Write the one line. A clever one-liner that needs decoding doesn't count.
6. **Otherwise** write the minimum new code, in the layer, style and naming the codebase already uses.

No wrappers, abstractions, options, config switches or "for later" code that nobody asked for. Deleting code beats adding it.

## 2. Touch points

Before the first edit, list every place the change must reach:
- callers (`graphify callers NAME`, or `rg -n -w NAME`);
- tests and fixtures;
- types, interfaces and exported or public API;
- config, environment variables, feature flags;
- migrations and seed data;
- docs that describe the API you change.

For a bug fix, check every caller of the function first, then fix the root cause once, in the shared code, rather than patching each caller.

## 3. Edit over Write

- `Edit` existing files. Make `old_string` the smallest snippet that is unique in the file: usually a few lines.
- Several small edits beat one large one. Never re-type unchanged code.
- `Write` only new files, generated files, or a rewrite the user asked for.
- Keep the file's formatting, structure and naming.
- The `Edit` result is the new truth; don't re-read the file to check it.

## 4. Never cut

Validation at trust boundaries (user input, network data, file parsing), authentication and authorization checks, error handling that prevents data loss or corruption, existing security controls (escaping, CSRF tokens, rate limits), accessibility (labels, roles, focus order, keyboard access, contrast), timing or calibration that real hardware needs, and anything the user asked for. Code you move or merge keeps its validation and error handling.

These belong to row 1 of the precedence table. If the user asks you to remove one, state the risk in one plain paragraph; after that it is their call.

## 5. One check for new logic

New non-trivial logic gets one small test or an assert-based self-check: a branch, a loop, a parser, anything touching money or security, or a whole new script. Trivial changes need none. Lazy code without its check is unfinished.

## 6. The `shortcut:` ledger

A deliberate simplification with a known limit gets a comment where it lives, in the language's comment syntax:

```ts
// shortcut: in-memory rate limit resets on deploy, move it to Redis once we run more than one instance
```

```python
# shortcut: quadratic dedupe, fine below 10k rows; switch to a set when imports pass that
```

Format: `shortcut: LIMIT, WHEN TO UPGRADE`. The trigger must be observable, such as a size, a count or an event. "Later" is not a trigger, and a shortcut without one quietly becomes permanent.

The comments are the ledger. List the entries you added at the end of your report as `path:line: limit; upgrade when ...`. To harvest the whole ledger:

```bash
git grep -nE '(#|//|/[*]) ?shortcut:'
```

This is the same marker Ponytail's `/ponytail-debt` collects, so both tools read one ledger.

Deferred work that is not a simplification in code, such as a feature you didn't build or a refactor you skipped, goes under "Skipped" in the report. Don't create TODO files, tickets or issues unless asked.

## 7. Done means done

Stop when all of these hold:
1. the requested behaviour exists;
2. every touch point is updated;
3. the project's existing checks for the change pass: the tests, type checks and linters the repo already uses;
4. new non-trivial logic has its one check;
5. the diff holds nothing unrequested.

Then report and stop. No extra refactors, renames, formatting sweeps, dependency bumps or lists of offers. If a check cannot run (missing dependencies, no tests, no network), say so in one line. Never claim a check passed when it didn't run.

## 8. Re-reads

A file you have read is current unless, since then:
- you edited it (the `Edit` result already shows the change);
- the user edited it (Claude Code tells you in a reminder);
- a formatter, `lint --fix` or a code generator ran;
- a git operation changed the tree: checkout, pull, merge, rebase, stash, reset;
- a test or script wrote to it.

Re-read only the affected range.

## 9. Tool-call budgets

Every tool call counts: reads, searches, shell commands, edits, graph lookups. A subagent counts as one call here, but its own work still costs tokens, so do small things inline.

| Task | `full` | `ultra` |
|---|---|---|
| Lookup or question | 5 | 3 |
| Single-cause bug fix | 15 | 8 |
| Feature or multi-file change | 30 | 15 |
| Investigation or cross-module refactor | 40, checkpoint at 20 | 20, checkpoint at 10 |

`lite` has no hard budget; mention it when a task runs past these numbers.

Escalation:
- **At half the budget with no hypothesis:** change approach. Try a graph lookup, read the entry point, or ask the user one question.
- **At the budget:** stop. Report in four lines: what you found, what blocks you, the next call you would make, and your estimate to finish. Ask to extend or to narrow the task.
- **Unattended** (the user said to keep going without them): extend once by half and note it in the report. At the second limit, stop and report.
- **Signs to stop early:** rerunning a search you already ran, three reads in a row with nothing new, or a second guess at the same failing test. Step back and reread the error text.

A budget the user names replaces these defaults.

## 10. Talking to the user

- No sycophancy: no "great question", "you're absolutely right" or "excellent idea". When the user is wrong, say so and show the evidence. When you were wrong, say so in one line and fix it.
- Don't restate the request, narrate your tool calls, or summarize what the user can see in the diff.
- Ask a question only when a wrong guess would cause rework. Ask one, and give your default: "Assuming the v2 API unless you say otherwise."
- No unsolicited menus of follow-ups. Offer at most one next step, and only when it unblocks the user.

## 11. User override

Explicit instructions beat every default in this file: "read the whole file", "rewrite it", "explain in detail", "add the option", "budget 60", "skip the tests". They do not switch off row 1. A destructive action still goes through the escape hatch, and removing a protection still gets one plain paragraph on the risk before you do it.
