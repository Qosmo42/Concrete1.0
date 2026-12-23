# Running Discovery in three coding agents

The same six directories serve all three clients. Keep the controller short.
Use explicit invocation to separate two questions in an evaluation. Did the client
select the skill? Did following it improve the answer?

| Client | Project path | Explicit request | What to inspect |
|---|---|---|---|
| [Codex](https://developers.openai.com/codex/skills/) | `.agents/skills/` | `$discovery research` followed by the problem | Check for duplicate skill names in ancestor directories. Capture the selected skill and test artifacts. |
| [Pi](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/skills.md) | `.agents/skills/` | `/skill:discovery research` followed by the problem | Check startup diagnostics and use `/reload` after edits. |
| [Claude Code](https://code.claude.com/docs/en/skills) | `.claude/skills/` | `/discovery research` followed by the problem | Use the directory name as the command. Keep detailed examples in linked files. |

These are documented integration paths. The end-to-end scenario (`e2e.sh`) does not launch these clients.

Only Claude Code runs the ideation gate (`scripts/gate.py` as a PreToolUse hook, see the README). In Codex and Pi
the board still refuses out-of-order phases, but nothing blocks lookup during ideation. In a paired evaluation,
record whether the gate was installed: it is part of the treatment.

## Design choices from existing implementations

- [OpenAI's skill evaluation workflow](https://developers.openai.com/blog/eval-skills/) uses observable checks on a captured run. Here a counterexample must actually cause a failure. A persuasive explanation alone earns no credit. For automatic activation tests, also record the trace. An explicit command bypasses the selection test.
- [Anthropic's skill creator](https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md) compares runs with and without a skill. Keep the task constant and hide the arm during review. Our deterministic graders remove subjective scoring for small cases. Open designs still need reviewers.
- [Pi's skill loader](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/skills.md) supports the shared project directory. Keep scripts relative to the skill and avoid a second copy for Pi when Codex already uses the same workspace.
- [Codex skill documentation](https://developers.openai.com/codex/skills/) describes loading instructions on demand. The controller now links to worked examples only after candidate generation to reduce anchoring. This design hypothesis still needs a controlled test.

## Run a paired evaluation

1. Print a task outside the client with `python3 challenges.py events`. Other choices are `schedule`, `packing` and `reads`. Keep graders and worked examples outside the agent workspace.
2. Start independent sessions with the same model snapshot, effort, input, tools and total token and time limits. Use a clean workspace with no Discovery installation for control. In treatment load only the controller and invoke creative mode. Forbid reading examples, external lookup and executing the grader in both arms. Record any instruction access and failures.
3. Save raw answers unchanged. Run `python3 challenges.py events control.json treatment.json`. Each file gets a separate verdict. Nonzero exit means at least one failure. Count missing answers as failures.
4. Randomize order within pairs. Report both-pass, both-fail and each side's wins, plus cost and latency including skill loading. Separate each model and client. Do not treat repeated trials of the same prompt as independent tasks.
5. For open-ended problems, hide the arm from two reviewers. Group proposals by how they change the process. Count only mechanisms that meet constraints and pass a discriminator. Record disagreements. Add private unseen tasks before making claims about transfer.

The four public tasks are regression fixtures. They are too small and exposed to estimate a general creativity effect. To test routing separately, try an unprefixed design request and a routine typo fix. Only the former should activate Discovery.
