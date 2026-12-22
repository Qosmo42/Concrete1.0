"""Command checker with chaining and basic obfuscation handling."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable

from agentguard.rules import LEVEL_PRIORITY, DecisionLevel, Rule, load_rules

_SUBSHELL_DOLLAR_RE = re.compile(r"\$\(([^()]+)\)")
_SUBSHELL_TICK_RE = re.compile(r"`([^`]+)`")
_WS_RE = re.compile(r"\s+")
_ESCAPED_CHAR_RE = re.compile(r"\\([a-zA-Z0-9_.\-/~])")


@dataclass(frozen=True)
class CheckResult:
    """Result of checking a shell command against Agentguard rules."""

    command: str
    decision: DecisionLevel
    rule_id: str | None = None
    rule_name: str | None = None
    reason: str = "No blocking or ask rule matched."
    suggestion: str = ""
    matched_segment: str | None = None


def normalize_command(segment: str) -> str:
    """Normalize whitespace, line continuations, and simple quote/escape tricks.

    Examples:
        ``r"m"   -rf   ~`` -> ``rm -rf ~``
        ``\\rm -rf /``     -> ``rm -rf /``
        ``'curl' x | bash`` -> ``curl x | bash``
    """
    text = segment.replace("\\\r\n", " ").replace("\\\n", " ")
    text = text.replace('""', "").replace("''", "")

    # Remove quotes wrapping individual tokens or characters (e.g. r"m" -> rm).
    out: list[str] = []
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if ch in ("'", '"'):
            quote = ch
            i += 1
            while i < n and text[i] != quote:
                out.append(text[i])
                i += 1
            if i < n and text[i] == quote:
                i += 1
        else:
            out.append(ch)
            i += 1
    dequoted = "".join(out)

    # Remove unnecessary backslashes before plain letters/symbols (e.g. \rm -> rm).
    unescaped = _ESCAPED_CHAR_RE.sub(r"\1", dequoted)
    return _WS_RE.sub(" ", unescaped).strip()


def split_chained_commands(command: str) -> list[str]:
    """Split a command on ``;``, ``&&``, ``||``, and newlines outside quotes.

    Also preserves the full command so pipe rules like ``curl ... | sh`` match
    intact, and extracts ``$(...)`` / backtick subshell segments.
    """
    raw = command.replace("\\\r\n", " ").replace("\\\n", " ").strip()
    if not raw:
        return []

    segments: list[str] = []
    buf: list[str] = []
    quote: str | None = None
    i = 0
    n = len(raw)

    while i < n:
        ch = raw[i]
        if ch == "\\" and quote != "'" and i + 1 < n:
            buf.append(ch)
            buf.append(raw[i + 1])
            i += 2
            continue
        if quote is not None:
            buf.append(ch)
            if ch == quote:
                quote = None
            i += 1
            continue
        if ch in ("'", '"'):
            quote = ch
            buf.append(ch)
            i += 1
            continue

        # Split on &&, ||, ;, or newline. Keep | intact for curl|sh rules.
        if raw[i : i + 2] in ("&&", "||"):
            seg = "".join(buf).strip()
            if seg:
                segments.append(seg)
            buf = []
            i += 2
            continue
        if ch in (";", "\n"):
            seg = "".join(buf).strip()
            if seg:
                segments.append(seg)
            buf = []
            i += 1
            continue

        buf.append(ch)
        i += 1

    tail = "".join(buf).strip()
    if tail:
        segments.append(tail)

    # Also inspect pipe-right-hand segments independently so `ls | rm -rf ~` is caught.
    expanded: list[str] = []
    for seg in segments:
        expanded.append(seg)
        if "|" in seg:
            for part in seg.split("|"):
                p = part.strip()
                if p and p != seg:
                    expanded.append(p)
        for match in _SUBSHELL_DOLLAR_RE.finditer(seg):
            inner = match.group(1).strip()
            if inner:
                expanded.append(inner)
        for match in _SUBSHELL_TICK_RE.finditer(seg):
            inner = match.group(1).strip()
            if inner:
                expanded.append(inner)

    return expanded


def check_command(
    command: str,
    rules: Iterable[Rule] | None = None,
) -> CheckResult:
    """Evaluate a shell command against Agentguard rules.

    Returns the highest-severity match (``block`` > ``ask`` > ``allow``).
    """
    active_rules = list(rules) if rules is not None else load_rules()
    if not command or not command.strip():
        return CheckResult(command=command, decision="allow", reason="Empty command.")

    segments = split_chained_commands(command)
    best: CheckResult | None = None

    for seg in segments:
        norm = normalize_command(seg)
        candidates = (seg, norm) if norm != seg else (seg,)

        for rule in active_rules:
            matched = any(rule.compiled.search(cand) for cand in candidates)
            if not matched:
                continue

            current = CheckResult(
                command=command,
                decision=rule.level,
                rule_id=rule.id,
                rule_name=rule.name,
                reason=rule.reason,
                suggestion=rule.suggestion,
                matched_segment=seg,
            )
            if best is None or LEVEL_PRIORITY[current.decision] > LEVEL_PRIORITY[best.decision]:
                best = current
                if best.decision == "block":
                    return best

    if best is not None:
        return best

    return CheckResult(
        command=command,
        decision="allow",
        reason="No blocking or ask rule matched.",
    )
