"""Safe structured logging configuration with credential, token, and PII redaction."""

from __future__ import annotations

import logging
import re


_REDACTION_PATTERNS = (
    (re.compile(r"sk-[A-Za-z0-9_-]{12,}"), "[REDACTED_API_KEY]"),
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._-]{10,}"), r"\1[REDACTED_TOKEN]"),
    (re.compile(r"(?i)(x-demo-user\s*[=:]\s*)[^\s,;]+"), r"\1[REDACTED_DEMO_TOKEN]"),
    (re.compile(r"(?i)((?:api[_-]?key|token|secret|password|authorization)\s*[=:]\s*)[^\s,;]+"), r"\1[REDACTED]"),
    (
        re.compile(
            r"(?i)((?:net_pay|gross_earnings|total_deductions|basic_pay|annual_ctc|previous_ctc|monthly_stipend)\s*[=:]\s*)[^\s,;]+"
        ),
        r"\1[REDACTED_PAYROLL]",
    ),
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "[REDACTED_EMAIL]"),
)


def redact_sensitive_text(value: str) -> str:
    """Redact credentials, tokens, emails, and payroll figures from a log string."""
    sanitized = value
    for pattern, replacement in _REDACTION_PATTERNS:
        sanitized = pattern.sub(replacement, sanitized)
    return sanitized


class SecretRedactingFilter(logging.Filter):
    """Mask accidental credentials, tokens, payroll figures, or emails before log emission."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_sensitive_text(record.msg)
        if record.args:
            if isinstance(record.args, tuple):
                record.args = tuple(self._sanitize_arg(arg) for arg in record.args)
            elif isinstance(record.args, dict):
                record.args = {key: self._sanitize_arg(val) for key, val in record.args.items()}
        return True

    @staticmethod
    def _sanitize_arg(value: object) -> object:
        if isinstance(value, str):
            return redact_sensitive_text(value)
        return value


def configure_logging(level: int = logging.INFO) -> logging.Logger:
    """Configure root logging once with secret and PII redaction."""
    root = logging.getLogger()
    if not root.handlers:
        handler = logging.StreamHandler()
        formatter = logging.Formatter(
            "%(asctime)s | %(levelname)s | %(name)s | %(message)s",
            datefmt="%Y-%m-%dT%H:%M:%S",
        )
        handler.setFormatter(formatter)
        handler.addFilter(SecretRedactingFilter())
        root.addHandler(handler)
    else:
        for handler in root.handlers:
            if not any(isinstance(f, SecretRedactingFilter) for f in handler.filters):
                handler.addFilter(SecretRedactingFilter())
    root.setLevel(level)
    return logging.getLogger("hr_assistant")
