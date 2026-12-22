"""Deterministic read-only IOC extractor and defanger (zero external dependencies)."""
from __future__ import annotations

import ipaddress
import re

from defenderskills.models import IocBundle

IPV4_RE = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
URL_RE = re.compile(r"\b(?:https?|ftp)://[^\s<>'\"()]+", re.I)
EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
DOMAIN_RE = re.compile(
    r"\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+"
    r"(?:com|net|org|io|co|gov|edu|ru|cn|xyz|top|info|biz|invalid|test)\b",
    re.I,
)
SHA256_RE = re.compile(r"\b[0-9a-fA-F]{64}\b")
MD5_RE = re.compile(r"\b[0-9a-fA-F]{32}\b")

LOCAL_ONLY_NETS = (
    ipaddress.IPv4Network("10.0.0.0/8"),
    ipaddress.IPv4Network("172.16.0.0/12"),
    ipaddress.IPv4Network("192.168.0.0/16"),
    ipaddress.IPv4Network("127.0.0.0/8"),
    ipaddress.IPv4Network("169.254.0.0/16"),
    ipaddress.IPv4Network("0.0.0.0/8"),
)

_DEFANGED_SCHEMES = {"http": "hxxp", "https": "hxxps", "ftp": "fxp"}


def _defang_scheme(match: re.Match[str]) -> str:
    scheme = match.group(1).lower()
    return _DEFANGED_SCHEMES.get(scheme, scheme) + "://"


def defang(value: str) -> str:
    """Safely defang URLs, domains, and IPs so indicators cannot be clicked accidentally."""
    out = re.sub(r"\b(https?|ftp)://", _defang_scheme, value, flags=re.I)
    return out.replace(".", "[.]")


def _is_external_ipv4(raw: str) -> bool:
    try:
        ip = ipaddress.IPv4Address(raw)
        if ip.is_multicast:
            return False
        return not any(ip in net for net in LOCAL_ONLY_NETS)
    except ValueError:
        return False


def extract_iocs(
    text: str,
    *,
    include_private_ips: bool = False,
    defang_output: bool = True,
) -> IocBundle:
    """Extract and deduplicate network and file-hash indicators from arbitrary text."""
    raw_ips = []
    for m in IPV4_RE.findall(text):
        try:
            ipaddress.IPv4Address(m)
        except ValueError:
            continue
        if include_private_ips or _is_external_ipv4(m):
            raw_ips.append(m)

    raw_urls = [u.rstrip(".,;:)") for u in URL_RE.findall(text)]
    raw_emails = [e.lower() for e in EMAIL_RE.findall(text)]
    email_domains = {e.split("@", 1)[1] for e in raw_emails}
    raw_domains = [d.lower() for d in DOMAIN_RE.findall(text) if d.lower() not in email_domains]
    sha256s = sorted({h.lower() for h in SHA256_RE.findall(text)})
    sha_substrings = " ".join(sha256s)
    md5s = sorted({h.lower() for h in MD5_RE.findall(text) if h.lower() not in sha_substrings})

    fmt = defang if defang_output else (lambda s: s)
    return IocBundle(
        ipv4=tuple(sorted({fmt(x) for x in raw_ips})),
        domains=tuple(sorted({fmt(x) for x in raw_domains})),
        urls=tuple(sorted({fmt(x) for x in raw_urls})),
        emails=tuple(sorted(set(raw_emails))),
        sha256=tuple(sha256s),
        md5=tuple(md5s),
    )
