# insuranceAgent — Claude Code notes

- Spec: `docs/superpowers/specs/2026-10-02-insurance-agent-core-design.md`. Plan: `docs/superpowers/plans/2026-10-02-insurance-agent-core.md`.
- Tests: `.venv/bin/pytest` before any commit. Tests stay offline: Claude is `app.agent.client.FakeClient`, NPPES/ntfy use `httpx.MockTransport`.
- Never commit `data/`, `logs/`, `~/.config/insuranceAgent/`. Member IDs/DOB live only in the SQLite file on the mini.
- Deploy = `git push mini main` (mini-ops post-receive → `scripts/install.sh`). Never edit files on the mini by hand.
- Model is `claude-opus-5-5`; no `thinking` param, no forced `tool_choice`, strict client tools. See the claude-api skill before touching `app/agent/runner.py`.
- Playbooks (`app/playbooks/*.md`) and `plan_facts` are the domain knowledge; prefer editing those over code.
- Commit trailers: `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01BhDRsnA9x63s35hWx5jg1p`.
