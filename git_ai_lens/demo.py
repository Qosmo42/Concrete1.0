"""Realistic temporary Git repository generator for `--demo` mode."""

from __future__ import annotations

import os
import subprocess
import tempfile
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterator, List, Tuple


def _git(repo: Path, args: List[str], commit_dt: datetime | None = None) -> None:
    env = os.environ.copy()
    env.setdefault("GIT_AUTHOR_NAME", "Alex Kim")
    env.setdefault("GIT_AUTHOR_EMAIL", "alex@example.com")
    env.setdefault("GIT_COMMITTER_NAME", "Alex Kim")
    env.setdefault("GIT_COMMITTER_EMAIL", "alex@example.com")
    if commit_dt is not None:
        iso = commit_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        env["GIT_AUTHOR_DATE"] = iso
        env["GIT_COMMITTER_DATE"] = iso
    proc = subprocess.run(
        ["git", "-C", str(repo), *args],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Demo git command failed: {proc.stderr.strip()}")


def _write_lines(repo: Path, rel_path: str, lines: List[str]) -> None:
    target = repo / rel_path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("\n".join(lines) + "\n", encoding="utf-8")


@contextmanager
def create_demo_repo() -> Iterator[Path]:
    """Create a realistic 21-commit multi-agent sample repo in a temp directory."""
    with tempfile.TemporaryDirectory(prefix="git-ai-lens-demo-") as tmp:
        repo = Path(tmp) / "acme-saas-api"
        repo.mkdir(parents=True, exist_ok=True)
        _git(repo, ["init", "-q"])
        _git(repo, ["config", "user.name", "Alex Kim"])
        _git(repo, ["config", "user.email", "alex@example.com"])

        base_dt = datetime.now(timezone.utc) - timedelta(days=28)

        plan: List[Tuple[int, int, str, int, str, str]] = [
            (0, 9, "src/server.ts", 65, "create", "feat: bootstrap HTTP server and healthcheck"),
            (1, 10, "src/db/schema.sql", 48, "create", "feat: add initial Postgres schema"),
            (2, 14, "src/auth/oauth.ts", 90, "create", "feat: implement OAuth2 PKCE flow\n\nCo-Authored-By: Claude <noreply@anthropic.com>"),
            (3, 11, "src/auth/oauth.ts", 75, "rewrite_half", "fix: handle expired refresh tokens in OAuth\n\nCo-Authored-By: Claude <noreply@anthropic.com>"),
            (3, 15, "src/auth/oauth.ts", 82, "rewrite_half", "fix: retry token exchange on transient 502\n\nCo-Authored-By: Claude <noreply@anthropic.com>"),
            (4, 10, "src/auth/oauth.ts", 78, "rewrite_small", "refactor: simplify OAuth state validation\n\nCo-Authored-By: Cursor <cursoragent@cursor.com>"),
            (6, 9, "src/billing/stripe.ts", 110, "create", "feat: add Stripe checkout session endpoint\n\nCo-Authored-By: Cursor <cursoragent@cursor.com>"),
            (7, 13, "src/billing/webhook.ts", 95, "create", "feat: add Stripe webhook signature verification\n\nCo-Authored-By: OpenAI Codex <codex@openai.com>"),
            (7, 16, "src/billing/webhook.ts", 80, "rewrite_half", "fix: parse raw request buffer before signature check\n\nCo-Authored-By: OpenAI Codex <codex@openai.com>"),
            (8, 10, "src/billing/webhook.ts", 84, "rewrite_half", "fix: idempotency guard for duplicate invoice events\n\nCo-Authored-By: Claude <noreply@anthropic.com>"),
            (10, 11, "src/core/rate_limit.ts", 70, "create", "feat: add sliding-window rate limiter"),
            (11, 14, "src/core/config.ts", 52, "create", "feat: add typed env configuration loader"),
            (13, 15, "tests/auth.test.ts", 85, "create", "test: add OAuth PKCE integration tests\n\nCo-Authored-By: GitHub Copilot <copilot@github.com>"),
            (14, 10, "tests/billing.test.ts", 74, "create", "test: add webhook replay tests\n\nCo-Authored-By: Gemini <gemini-cli@google.com>"),
            (16, 12, "src/api/projects.ts", 96, "create", "feat: add projects CRUD router\n\nCo-Authored-By: Claude <noreply@anthropic.com>"),
            (18, 9, "src/api/projects.ts", 104, "append", "feat: add pagination cursor to projects list\n\nCo-Authored-By: Claude <noreply@anthropic.com>"),
            (19, 14, "src/core/rate_limit.ts", 76, "append", "perf: cache rate-limit buckets in memory"),
            (21, 11, "src/api/webhooks.ts", 64, "create", "feat: add outbound webhook dispatcher\n\nCo-Authored-By: Cursor <cursoragent@cursor.com>"),
            (22, 16, "src/api/webhooks.ts", 58, "rewrite_small", "fix: exponential backoff jitter for webhook retries\n\nCo-Authored-By: Cursor <cursoragent@cursor.com>"),
            (24, 10, "docs/architecture.md", 55, "create", "docs: document auth and billing data flows\n\nCo-Authored-By: Gemini <gemini-cli@google.com>"),
            (26, 15, "src/server.ts", 72, "append", "feat: wire graceful shutdown hooks"),
        ]

        file_state: dict[str, List[str]] = {}
        for idx, (day_off, hour_off, rel_path, count, mode, msg) in enumerate(plan, start=1):
            current = file_state.get(rel_path, [])
            if mode == "create":
                new_lines = [f"// {rel_path} v{idx} line {i}" for i in range(1, count + 1)]
            elif mode == "append":
                extra = max(6, count - len(current))
                new_lines = current + [f"// {rel_path} c{idx} added {i}" for i in range(1, extra + 1)]
            elif mode == "rewrite_half":
                keep = len(current) // 2
                new_lines = current[:keep] + [
                    f"// {rel_path} c{idx} reworked {i}" for i in range(1, max(12, count - keep) + 1)
                ]
            else:
                keep = int(len(current) * 0.75)
                new_lines = current[:keep] + [
                    f"// {rel_path} c{idx} refined {i}" for i in range(1, max(8, count - keep) + 1)
                ]

            file_state[rel_path] = new_lines
            _write_lines(repo, rel_path, new_lines)
            _git(repo, ["add", rel_path])
            dt = base_dt + timedelta(days=day_off, hours=hour_off)
            _git(repo, ["commit", "-q", "-m", msg], commit_dt=dt)

        yield repo
