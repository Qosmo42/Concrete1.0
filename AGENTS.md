# AGENTS.md — Launch Shield Pro

You have access to `launch-shield-pro`, a purely **defensive** 27-point pre-launch security audit skill.

## Rules
- Only audit files, repositories, archives, APKs, or URLs that the user owns or is authorized to assess.
- Prefer `python3 scripts/shield_audit.py scan <path> --out-txt ثغرات.txt` for static checks and `url <https://...>` for read-only header self-checks.
- Never perform brute-forcing, credential stuffing, unauthorized scanning, or exploit generation.
- Always format exported Arabic reports cleanly with `___` section dividers inside `ثغرات.txt`.
