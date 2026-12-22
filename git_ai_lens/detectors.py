"""AI coding agent attribution detectors (verified trailers & transparent heuristics)."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import List, Optional, Tuple


@dataclass(frozen=True)
class AttributionResult:
    """Result of classifying a single commit."""

    is_ai: bool
    agent: str  # "Human" or specific agent name (e.g. "Claude Code")
    confidence: str  # "verified" | "heuristic" | "human"
    matched_signal: str = ""


# Ordered from most specific to most general.
# Each entry: (agent_name, compiled_regex_list)
_VERIFIED_PATTERNS: List[Tuple[str, List[re.Pattern[str]]]] = [
    (
        "Claude Code",
        [
            re.compile(r"co-authored-by:\s*claude\b", re.IGNORECASE),
            re.compile(r"noreply@anthropic\.com", re.IGNORECASE),
            re.compile(r"generated with\s+\[?claude code\]?", re.IGNORECASE),
            re.compile(r"\bclaude\[bot\]", re.IGNORECASE),
        ],
    ),
    (
        "Cursor",
        [
            re.compile(r"co-authored-by:\s*cursor\b", re.IGNORECASE),
            re.compile(r"cursoragent@cursor\.com", re.IGNORECASE),
            re.compile(r"\bcursor agent\b", re.IGNORECASE),
        ],
    ),
    (
        "GitHub Copilot",
        [
            re.compile(r"co-authored-by:\s*(github\s+)?copilot\b", re.IGNORECASE),
            re.compile(r"copilot@github\.com", re.IGNORECASE),
            re.compile(r"copilot-swe-agent", re.IGNORECASE),
        ],
    ),
    (
        "OpenAI Codex",
        [
            re.compile(r"co-authored-by:\s*(openai\s+)?codex\b", re.IGNORECASE),
            re.compile(r"codex@openai\.com", re.IGNORECASE),
            re.compile(r"generated with\s+codex", re.IGNORECASE),
        ],
    ),
    (
        "Gemini CLI",
        [
            re.compile(r"co-authored-by:\s*gemini\b", re.IGNORECASE),
            re.compile(r"gemini-cli", re.IGNORECASE),
            re.compile(r"gemini-code-assist", re.IGNORECASE),
        ],
    ),
    (
        "Aider",
        [
            re.compile(r"co-authored-by:\s*aider\b", re.IGNORECASE),
            re.compile(r"\(aider\)", re.IGNORECASE),
            re.compile(r"aider@aider\.chat", re.IGNORECASE),
        ],
    ),
    (
        "Devin",
        [
            re.compile(r"co-authored-by:\s*devin\b", re.IGNORECASE),
            re.compile(r"devin-ai-integration", re.IGNORECASE),
            re.compile(r"devin@cognition", re.IGNORECASE),
        ],
    ),
    (
        "Windsurf",
        [
            re.compile(r"co-authored-by:\s*windsurf\b", re.IGNORECASE),
            re.compile(r"windsurf@codeium\.com", re.IGNORECASE),
            re.compile(r"cascade@codeium\.com", re.IGNORECASE),
        ],
    ),
    (
        "AI Bot",
        [
            re.compile(r"\b(sweep-ai|coderabbitai|amazon-q-developer)\[bot\]", re.IGNORECASE),
            re.compile(r"co-authored-by:.*\b(ai assistant|coding agent)\b", re.IGNORECASE),
        ],
    ),
]


def detect_verified_attribution(
    author_name: str,
    author_email: str,
    committer_name: str,
    committer_email: str,
    message: str,
) -> Optional[AttributionResult]:
    """Detect explicit, verifiable AI coding agent attribution from git metadata."""
    haystack = "\n".join(
        [
            author_name,
            author_email,
            committer_name,
            committer_email,
            message,
        ]
    )
    for agent_name, patterns in _VERIFIED_PATTERNS:
        for pattern in patterns:
            match = pattern.search(haystack)
            if match:
                return AttributionResult(
                    is_ai=True,
                    agent=agent_name,
                    confidence="verified",
                    matched_signal=match.group(0).strip(),
                )
    return None


def detect_heuristic_signal(
    lines_added: int,
    files_changed: int,
    seconds_since_prev_same_author: Optional[int],
    subject: str,
) -> Optional[AttributionResult]:
    """Transparent, opt-in heuristic for unattributed high-velocity AI bursts.

    Never mixed with verified attribution counts unless the user explicitly enables
    --include-heuristics; otherwise reported strictly as a separate informational signal.
    """
    if (
        seconds_since_prev_same_author is not None
        and 0 < seconds_since_prev_same_author <= 300
        and lines_added >= 180
        and files_changed >= 3
    ):
        return AttributionResult(
            is_ai=True,
            agent="Unattributed Burst",
            confidence="heuristic",
            matched_signal=f"+{lines_added} lines across {files_changed} files in {seconds_since_prev_same_author}s",
        )
    if lines_added >= 450 and files_changed >= 6 and not subject.lower().startswith(("merge ", "revert ", "chore(deps)")):
        return AttributionResult(
            is_ai=True,
            agent="Unattributed Burst",
            confidence="heuristic",
            matched_signal=f"+{lines_added} lines across {files_changed} files in single commit",
        )
    return None


def classify_commit(
    author_name: str,
    author_email: str,
    committer_name: str,
    committer_email: str,
    message: str,
    lines_added: int,
    files_changed: int,
    seconds_since_prev_same_author: Optional[int] = None,
    include_heuristics: bool = False,
) -> AttributionResult:
    """Classify a commit into verified AI, optional heuristic AI, or Human."""
    verified = detect_verified_attribution(
        author_name=author_name,
        author_email=author_email,
        committer_name=committer_name,
        committer_email=committer_email,
        message=message,
    )
    if verified is not None:
        return verified

    if include_heuristics:
        subject = message.splitlines()[0] if message else ""
        heuristic = detect_heuristic_signal(
            lines_added=lines_added,
            files_changed=files_changed,
            seconds_since_prev_same_author=seconds_since_prev_same_author,
            subject=subject,
        )
        if heuristic is not None:
            return heuristic

    return AttributionResult(is_ai=False, agent="Human", confidence="human", matched_signal="")
