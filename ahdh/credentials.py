"""Recognize credential markers at AHDH data boundaries."""

import re


_PRIVATE_KEY_HEADER = r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----"
CREDENTIAL_MARKERS = re.compile(
    _PRIVATE_KEY_HEADER +
    r"|(?<![A-Za-z0-9_-])(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}"
    r"|sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}"
    r"|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{35}"
    r"|xox[baprs]-[A-Za-z0-9-]{20,}"
    r"|eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{16,})(?![A-Za-z0-9_-])"
    r"|(?i:\bbearer[ \t]+)[A-Za-z0-9._~+/-]{24,}=*"
)


_PRIVATE_KEY_BLOCK = re.compile(
    _PRIVATE_KEY_HEADER + r".*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----|\Z)", re.DOTALL
)


def redact_credentials(text):
    text = _PRIVATE_KEY_BLOCK.sub("[credencial omitida]", text)
    return CREDENTIAL_MARKERS.sub("[credencial omitida]", text)

MAX_DIAGNOSTIC_SCAN_BYTES = 1024 * 1024


def sanitized_output_tail(stream, max_bytes):
    if stream.seek(0, 2) > MAX_DIAGNOSTIC_SCAN_BYTES:
        return "Salida omitida: el proceso generó más de 1 MiB."
    stream.seek(0)
    text = redact_credentials(stream.read(MAX_DIAGNOSTIC_SCAN_BYTES).decode("utf-8", errors="replace"))
    return text.encode("utf-8")[-max_bytes:].decode("utf-8", errors="ignore")
