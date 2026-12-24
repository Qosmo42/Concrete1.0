"""Keep shareable outputs free of endpoints, hostnames, usernames and local paths.

The endpoint used for a run is stored only in .local/endpoints.json (git-ignored,
outside results/) so a run can be resumed. Everything under results/ and
comparisons/ goes through scrub() before it is written, and `run.py audit`
re-checks every file there for leaks.
"""
import getpass
import json
import os
import re
import socket
import urllib.parse

from lqg import claude_code, codex

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL = os.path.join(HERE, ".local")
ENDPOINTS = os.path.join(LOCAL, "endpoints.json")
REDACTED = "<redacted>"
_IPV4 = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")


def _host_terms(url: str) -> set[str]:
    terms = set()
    u = urllib.parse.urlsplit(url if "://" in url else "//" + url)
    host = (u.hostname or "").lower()
    if not host:
        return terms
    terms.add(host)
    if u.netloc:
        terms.add(u.netloc.lower())
    labels = host.split(".")
    if len(labels) > 1 and not _IPV4.fullmatch(host):
        terms.add(labels[0])                    # e.g. "llm-box"
        if len(labels) > 2:
            terms.add(".".join(labels[1:]))     # e.g. "example.net"
    return {t for t in terms if len(t) >= 4 and t not in ("localhost", "127.0.0.1", "0.0.0.0")}


def load_endpoints() -> dict:
    try:
        with open(ENDPOINTS) as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return {}


def save_endpoint(label: str, base_url: str):
    os.makedirs(LOCAL, exist_ok=True)
    with open(os.path.join(LOCAL, ".gitignore"), "w") as f:
        f.write("*\n")
    d = load_endpoints()
    d[label] = base_url
    with open(ENDPOINTS, "w") as f:
        json.dump(d, f, indent=1)


SECRETS = set()  # values (e.g. API keys) that must never appear in written files


def add_secret(value):
    if value and len(value) >= 6:
        SECRETS.add(value)


def sensitive_terms(extra_urls=()) -> list[str]:
    terms = {s.lower() for s in SECRETS} | claude_code.account_terms() | codex.account_terms()
    for url in list(extra_urls) + list(load_endpoints().values()):
        if url:
            terms |= _host_terms(url)
    try:
        hn = socket.gethostname()
        if len(hn) >= 4:
            terms |= {hn.lower(), hn.split(".")[0].lower()}
    except OSError:
        pass
    return sorted(terms, key=len, reverse=True)


def _user():
    try:
        u = getpass.getuser()
        return u if len(u) >= 3 else None
    except Exception:  # noqa: BLE001 - no passwd entry in some containers
        return None


def scrub_text(s: str, terms: list[str]) -> str:
    home = os.path.expanduser("~")
    if home and home != "/":
        s = s.replace(home, "~")
    for t in terms:
        s = re.sub(re.escape(t), REDACTED, s, flags=re.I)
    user = _user()
    if user:
        s = re.sub(rf"(?<![A-Za-z0-9_]){re.escape(user)}(?![A-Za-z0-9_])", "<user>", s)
    return s


def scrub(obj, terms):
    if isinstance(obj, str):
        return scrub_text(obj, terms)
    if isinstance(obj, list):
        return [scrub(x, terms) for x in obj]
    if isinstance(obj, dict):
        return {scrub_text(k, terms) if isinstance(k, str) else k: scrub(v, terms) for k, v in obj.items()}
    return obj


def audit(paths) -> list[tuple[str, str]]:
    """Return (file, leaked term) for every sensitive string found in files under paths."""
    terms = sensitive_terms()
    home = os.path.expanduser("~")
    user = _user()
    leaks = []
    for root in paths:
        for dp, _, files in os.walk(root):
            for fn in files:
                p = os.path.join(dp, fn)
                try:
                    with open(p, encoding="utf-8", errors="ignore") as f:
                        txt = f.read()
                except OSError:
                    continue
                low = txt.lower()
                for t in terms:
                    if t in low:
                        leaks.append((p, t))
                if home and home != "/" and home in txt:
                    leaks.append((p, home))
                if user and re.search(rf"(?<![A-Za-z0-9_]){re.escape(user)}(?![A-Za-z0-9_])", txt):
                    leaks.append((p, f"username {user}"))
                if "base_url" in txt and fn.endswith(".json"):
                    leaks.append((p, "base_url field"))
    return leaks
