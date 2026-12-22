"""Read-only RFC-5322 .eml phishing triage analyzer using Python stdlib email."""
from __future__ import annotations

import email
import hashlib
import re
from email import policy
from email.utils import parseaddr
from pathlib import Path

from defenderskills.iocs import extract_iocs
from defenderskills.models import AttachmentMeta, EmailVerdict

HIGH_RISK_EXTS = (
    ".exe",
    ".scr",
    ".js",
    ".vbs",
    ".ps1",
    ".bat",
    ".cmd",
    ".hta",
    ".iso",
    ".lnk",
    ".docm",
    ".xlsm",
    ".zip",
)


def _extract_domain(addr_header: str) -> str:
    _, addr = parseaddr(addr_header or "")
    return addr.split("@", 1)[1].lower() if "@" in addr else ""


def _parse_auth_result(auth_header: str, mechanism: str) -> str:
    m = re.search(rf"\b{mechanism}\s*=\s*([a-zA-Z0-9_-]+)", auth_header or "", re.I)
    return m.group(1).lower() if m else "missing"


def triage_eml_file(path: Path) -> EmailVerdict:
    """Analyze a local .eml file strictly offline and return a structured defensive verdict."""
    msg = email.message_from_bytes(path.read_bytes(), policy=policy.default)
    subject = str(msg.get("Subject", "")).strip()
    sender = str(msg.get("From", "")).strip()
    reply_to = str(msg.get("Reply-To", "")).strip()
    return_path = str(msg.get("Return-Path", "")).strip()
    auth_hdr = " ".join(str(v) for v in msg.get_all("Authentication-Results", []))
    received_hdrs = msg.get_all("Received", [])

    spf = _parse_auth_result(auth_hdr, "spf")
    dkim = _parse_auth_result(auth_hdr, "dkim")
    dmarc = _parse_auth_result(auth_hdr, "dmarc")

    body_parts: list[str] = []
    attachments: list[AttachmentMeta] = []
    for part in msg.walk():
        disp = str(part.get_content_disposition() or "").lower()
        fname = part.get_filename()
        if disp == "attachment" or fname:
            payload = part.get_payload(decode=True) or b""
            attachments.append(
                AttachmentMeta(
                    fname or "unnamed.bin",
                    part.get_content_type(),
                    len(payload),
                    hashlib.sha256(payload).hexdigest(),
                )
            )
        elif part.get_content_type() in ("text/plain", "text/html"):
            try:
                body_parts.append(str(part.get_content()))
            except Exception:
                pass

    iocs = extract_iocs(
        "\n".join([subject, sender, reply_to, return_path, *body_parts]),
        include_private_ips=False,
        defang_output=True,
    )
    signals: list[str] = []
    score = 0

    from_dom = _extract_domain(sender)
    reply_dom = _extract_domain(reply_to)
    rp_dom = _extract_domain(return_path)
    if reply_dom and from_dom and reply_dom != from_dom:
        signals.append(f"Reply-To domain ({reply_dom}) differs from From domain ({from_dom})")
        score += 25
    if rp_dom and from_dom and rp_dom != from_dom:
        signals.append(f"Return-Path domain ({rp_dom}) differs from From domain ({from_dom})")
        score += 15
    for mech, val in (("SPF", spf), ("DKIM", dkim), ("DMARC", dmarc)):
        if val in ("fail", "softfail", "permerror"):
            signals.append(f"{mech} authentication failed ({val})")
            score += 20
        elif val == "missing":
            signals.append(f"{mech} authentication header missing")
            score += 5
    for att in attachments:
        if att.filename.lower().endswith(HIGH_RISK_EXTS):
            signals.append(f"High-risk attachment type: {att.filename}")
            score += 30
    if iocs.urls:
        signals.append(f"Contains {len(iocs.urls)} external URL(s) for verification")
        score += 10

    score = min(100, score)
    verdict = "HIGH_RISK" if score >= 50 else ("SUSPICIOUS" if score >= 20 else "LOW")
    return EmailVerdict(
        str(path),
        subject,
        sender,
        reply_to,
        return_path,
        spf,
        dkim,
        dmarc,
        len(received_hdrs),
        score,
        verdict,
        tuple(signals),
        tuple(attachments),
        iocs,
    )
