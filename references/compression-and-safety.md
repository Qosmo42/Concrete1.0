# Compression and safety

How each tier writes, how to fold tool output without losing anything that matters, and when the safety escape hatch overrides the tier.

Contents: 1. What compresses · 2. Tiers with examples · 3. Exactness · 4. Folding tool output · 5. Safety escape hatch · 6. Anti-patterns

## 1. What compresses

Only your own narration: status lines, explanations, reports to the user. These keep their normal register in every tier: code and comments, commit messages (follow the repo's convention), PR descriptions, docs, READMEs, anything the user will paste or send, and text you write into files.

## 2. Tiers with examples

| Tier | Writing rules |
|---|---|
| `lite` | Complete sentences. No greeting, praise, restating, hedging or closing offer. Same content as a careful engineer's note. |
| `full` | Fragments allowed. Drop articles, filler verbs and pleasantries. Lead with the result. Arrows (→) for cause and effect. |
| `ultra` | Telegraphic. Symbols (→ = ✓ ✗) and common abbreviations (cfg, fn, repo, req, env). One line per fact. Never abbreviate identifiers, paths or errors. |
| `off` | Normal Claude Code style. |

Example 1, a bug-fix report.

- `off`: "I found the cause of the repeated requests. `ProfilePage` creates a new `user` object on every render and passes it to `ProfileCard`. Because the `useEffect` in `ProfileCard.tsx` lists `user` as a dependency, the effect runs after every render and refetches the profile. I wrapped the object in `useMemo` at `ProfilePage.tsx:41`, so its identity only changes when the data does. All 128 tests pass. Let me know if you want me to check other components for the same pattern."
- `lite`: "The effect in `ProfileCard.tsx` depends on `user`, which `ProfilePage` rebuilds on every render, so it refetches each time. I memoized `user` at `ProfilePage.tsx:41`; 128 tests pass."
- `full`: "Cause: `ProfilePage` rebuilds `user` each render → `ProfileCard` effect refires. Fix: `useMemo` at `ProfilePage.tsx:41`. 128 tests pass."
- `ultra`: "`user` new ref per render → effect loop. `useMemo` @ `ProfilePage.tsx:41`. 128 ✓"

Example 2, an explanation ("how does auth work here?").

- `lite`: "Login posts to `/api/session` (`routes/session.ts:12`), which checks the password with `verifyPassword` (`lib/crypto.ts:30`) and sets an httpOnly cookie. Every API route runs `requireSession` (`middleware/auth.ts:8`), which loads the session from Redis and answers 401 when it has expired."
- `full`: "Login: POST `/api/session` (`routes/session.ts:12`) → `verifyPassword` (`lib/crypto.ts:30`) → httpOnly cookie. Each request: `requireSession` (`middleware/auth.ts:8`) loads the session from Redis; expired → 401."
- `ultra`: "POST `/api/session` → `verifyPassword` → cookie. Each req: `requireSession` → Redis → 401 if expired. Refs: `routes/session.ts:12`, `lib/crypto.ts:30`, `middleware/auth.ts:8`."

Every tier keeps the identifiers, the `path:line` references, the numbers and the condition ("when it has expired"). What goes is wording, never facts.

Pick a lighter tier when the reader needs to learn rather than act: onboarding, design discussions, explaining a trade-off. If a terse answer makes the user ask again, it cost more than it saved.

## 3. Exactness

Byte-exact in every tier:
- code blocks, diffs and commands;
- identifiers, file paths, `path:line` references, URLs;
- version numbers, numbers with their units, counts, hashes;
- error messages and log lines you quote;
- text the user wrote that you quote back.

Never drop words that flip or limit meaning: not, no, never, only, unless, except, before, after, at least, at most. "Only retry idempotent requests" and "retry requests" are different instructions.

When the graph and the source disagree, quote the source.

## 4. Folding tool output

Rules by kind of output:

- **Test logs.** Keep each failing test's name, its assertion line, expected and received values, the first frame in project code (`file:line`) and the runner's final summary. Passing tests become a count. Never paraphrase an assertion message.
- **Build and compiler logs.** Keep the first occurrence of each distinct error with its location and two or three lines of context, and the final status line. Collapse repeated warnings into one line with a count. Fix the first error first; later ones are often cascades.
- **Stack traces.** Keep the exception type and message exactly, the frames in project code, and the frame where control leaves your code. Fold library and framework frames into a count.
- **Diffs.** Never fold a diff you are about to apply or that the user asked to review. For orientation start with `git diff --stat`, then show only the hunks that matter, each hunk whole. Don't paraphrase hunk contents.
- **JSON and API responses.** Select the fields you need (`jq '.items[] | {id, status}'`); keys and values stay exact.
- **Long listings** (directory trees, dependency trees, `ls -R`): ask for counts or a filtered list (`wc -l`, `rg -l`) instead of the full listing.
- **Already folded output**, starting with `[fold-log]`: don't fold it again.

### fold-log.py

`$SKILL_DIR` stands for this skill's folder; SKILL.md shows the full path.

```bash
npm test 2>&1 | python3 "$SKILL_DIR/scripts/fold-log.py"                     # full: the defaults
pytest -q 2>&1 | python3 "$SKILL_DIR/scripts/fold-log.py" --min-lines 200    # lite: fold only long logs
cargo build 2>&1 | python3 "$SKILL_DIR/scripts/fold-log.py" --max-lines 40   # ultra: failures and summary
python3 "$SKILL_DIR/scripts/fold-log.py" < build.log                         # a saved log
```

Defaults: output of 60 lines or fewer passes through unchanged; longer output keeps at most 120 lines. Failure lines win over context, summaries and warnings when the cap bites. The last 10 lines stay unless they are passing-test lines or repeats, and the final non-empty line always stays. The header line reports the counts, for example:

```text
[fold-log] 146 lines -> 25 kept | failure-like 6, locations 2, summary 6 | raw: /tmp/fold-log-you/20261220T134507-cbe3970bae.log
```

"failure-like" counts lines that matched failure patterns, so it is a hint, not a verdict. The runner's own summary line decides.

Exit status: in `cmd 2>&1 | python3 fold-log.py` the pipeline returns fold-log's status, which is 0. Judge pass or fail from the kept summary, or put `set -o pipefail;` in front when the exit code itself matters (that compound command may need its own approval).

Reversibility: the raw log is written before folding, readable by its owner only, under a private folder in the system temp directory (or `--save-dir`). Markers name 1-based raw line numbers, so `[... 312 lines folded: raw L120-L431 ...]` reopens with a `Read` of the raw file at `offset` 120, `limit` 312. Never rerun a slow suite just to see folded lines. `--no-save` skips the raw copy and makes folds irreversible; use it only for throwaway output.

With the PostToolUse hook from `examples/hooks.settings.json`, Claude Code folds test, lint and build output on its own, whenever the command looks like a runner and its output exceeds 60 lines. Other commands, such as `git diff` or `cat`, are never touched.

## 5. Safety escape hatch

### Triggers

- **Security:** secrets, tokens or keys in code, logs or diffs; auth or authorization changes; permission, CORS, CSP or TLS changes; disabling a check, lint rule or test to get a green run; injection, XSS or SSRF exposure; a dependency with a known vulnerability.
- **Destructive or irreversible:** `rm -rf`, `git push --force`, `git reset --hard`, `git clean -f`, `git branch -D`, `git stash drop`, rewriting published history, dropping or truncating tables, destructive migrations, bulk updates without a `WHERE`, deleting cloud resources, production deploys, publishing packages, sending messages or email.
- **Data loss:** overwriting uncommitted work, lossy conversion or truncation, a migration without a backup, flushing a cache or queue that holds unprocessed work.
- **Confusion:** the user repeats a question, asks what you meant, contradicts your summary or says they are lost; ordered steps where one dropped word changes the order.

### Response shape

1. What will happen, in one sentence.
2. What could be lost or exposed, and who is affected.
3. The exact commands, in a code block.
4. How to undo it, or a plain statement that it cannot be undone.
5. A yes-or-no question naming the exact action, unless the user's latest message already asked for exactly that action.

Write it in complete sentences: no fragments, no abbreviations, no arrows standing in for "if" or "then". Keep negations, conditions and numbers explicit. Give each risk its own paragraph instead of a bullet among routine steps. Don't run the risky step in the turn you warn about it, unless the user already asked for that exact step.

### Resuming

Return to the active tier on the next message once the risk is settled: confirmed, declined or resolved. Don't repeat the warning unless the plan changes. If the user asks for more detail, answer that one message in full sentences, then resume. Don't use the hatch for routine, reversible actions such as creating a branch or running tests; a warning on everything is a warning on nothing.

### Example 1: force push requested in `ultra`

User: "ultra. squash the last 5 commits on main and force push"

> Force-pushing `main` replaces the shared history on the remote. Anyone who already pulled those five commits will have a diverged `main` and must reset their local copy, and open pull requests based on those commits may show conflicts.
>
> These are the commands I would run:
>
> ```bash
> git reset --soft HEAD~5
> git commit -m "Squash recent auth work"
> git push --force-with-lease origin main
> ```
>
> `--force-with-lease` refuses to overwrite commits that someone else pushed in the meantime. The old commits stay reachable through `git reflog` on this machine for a while, so the local squash can be undone; the remote rewrite can only be undone by force-pushing the old history back.
>
> Should I run these three commands on `main`? If not, I can squash onto a new branch and open a pull request instead.

After the user answers, the next reply is `ultra` again.

### Example 2: a secret found during an unrelated task, in `full`

> While fixing the date parser I found what looks like a live AWS access key in `config/dev.yml:14`, committed in `a1b2c3d`. Deleting the line does not remove it from git history, so anyone with access to the repository can still read it. Rotate the key in AWS first; I can then remove it from the file. Purging it from history is a separate, destructive rewrite that forces everyone to re-clone, so I will not do that unless you ask.
>
> Date parser: fixed at `src/date.ts:22`. 41 tests pass.

The warning gets full sentences; the routine result after it stays in the tier.

### Example 3: a lossy migration, in `lite`

> This migration drops `users.legacy_role`, which still holds values for 3,214 rows in the staging snapshot. Once it runs, those values are gone unless a backup exists. I can add a step that copies the column to `users_legacy_role_backup` first, or you can confirm that the data is no longer needed. Which do you want?

## 6. Anti-patterns

- Paraphrasing an error message instead of quoting it.
- Abbreviating an identifier or a path in `ultra`.
- Dropping "not" or "only" to save a word.
- Folding the one line that failed, or the summary that says it failed.
- Answering so tersely that the user has to ask again.
- Compressing a warning, a migration plan or a rollback procedure.
- Using `ultra` to teach.
