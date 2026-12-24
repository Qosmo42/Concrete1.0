"""Best-effort secret and personal-data redaction for imported history. A safety net, not a guarantee."""
from __future__ import annotations

import re
from pathlib import Path

RULES = [
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?-----END [A-Z ]*PRIVATE KEY-----", re.DOTALL), "[PRIVATE_KEY]"),
    (re.compile(r"\b(hf_[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}"
                r"|xox[abpr]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|glpat-[A-Za-z0-9_-]{20,})\b"), "[TOKEN]"),
    (re.compile(r"(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{12,}"), r"\1 [REDACTED]"),
    (re.compile(r"(?i)\b(api[_-]?key|access[_-]?token|token|secret|password|passwd|pwd)\b(\s*[:=]\s*)(['\"]?)[^\s'\"]{6,}"),
     r"\1\2\3[REDACTED]"),
    (re.compile(r"://[^/\s:@]+:[^/\s@]+@"), "://[CREDENTIALS]@"),
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[EMAIL]"),
    (re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b"), "[IP]"),
    (re.compile(r"(?<!\d)\+?\d[\d ()-]{8,}\d(?!\d)"), "[PHONE]"),
]

SECRET_NAME = re.compile(r"(?i)(key|token|secret|password|passwd|pat|credential|auth)")
SECRET_VALUE = RULES[1][0]


def redact(text: str) -> str:
    text = text.replace(str(Path.home()), "~")
    for rx, repl in RULES:
        text = rx.sub(repl, text)
    return text


def looks_secret(name: str, value: str) -> bool:
    return bool(SECRET_NAME.search(name) or SECRET_VALUE.search(value)) and not value.startswith("${")
