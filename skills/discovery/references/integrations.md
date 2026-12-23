# Optional handoffs
Record the installed upstream revision and budget before each run. These tools are optional. Never assume they are installed.

## K-Dense
If scientific-brainstorming is present, give it only the problem, hard constraints, evidence and budget. Ask for independently generated mechanisms and a falsifier per candidate. Compare with the local list after generation. Record overlapping mechanisms once. Do not send private inputs to remote services without authorization.
https://github.com/K-Dense-AI/scientific-agent-skills/tree/main/skills/scientific-brainstorming

## Sakana AI
For a runnable optimization problem, hand shinka-setup a working initial program, immutable constraints, objective direction, fixtures and timeout. Review initial.<ext> and evaluate.py. Confirm an invalid candidate loses and the baseline is reproducible. Keep unseen cases outside the search directory. Run shinka-run only in an isolated environment with explicit model, trial and cost limits. Abort on evaluator drift or budget exhaustion. Recheck the leading candidates on unseen cases and export results to the ledger. For text-only tasks use manual comparisons.
https://github.com/SakanaAI/ShinkaEvolve/blob/main/docs/agentic_usage.md
