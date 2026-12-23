# Working on this repository

## Log Driven Development

Work is proven when the application has run and its output and logs show what happened and why. Green tests are
not proof.

- No unit or integration tests, no TDD. Agents asked to write them fix fewer bugs, take longer and cost more:
  Kun Chen's measurements of Sonnet 5.5 on DeepSWE. Tests also become the target of reward hacking, so hundreds of
  green tests can sit next to the bugs that matter.
- Behaviour is pinned by an end-to-end scenario that goes through the real application as a user would: the CLIs
  in this repository, run on real inputs, their output read and compared (`e2e.sh`). Not calls of single functions.
- Every decision, refusal and external call logs its input, what was chosen, why, and how it ended. The idea board
  writes every command and refusal to `events.jsonl`, the gate every block; all records of one run share its id.
- The loop: write code with logs, run the real command, read the logs, fix. A bug must first be visible in the logs;
  if it is not, add the log first, then the fix.
- Cheap checks anytime: `python3 -m py_compile` on changed scripts. The E2E scenario runs once at the end of a task
  and in CI.
- Inline `assert` on an invariant is fine. Kept exceptions: security and isolation checks, LLM evals.
