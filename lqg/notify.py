"""Optional "run finished" push message through ntfy (https://ntfy.sh or a self-hosted server).

The topic works like a password on ntfy.sh, so it is never written to results/.
"""
import json
import re
import ssl
import urllib.parse
import urllib.request


def parse_target(text: str | None):
    """'my-topic' or 'https://ntfy.example.net/my-topic' -> (server, topic); None when off."""
    text = (text or "").strip()
    if not text or text.lower() == "none":
        return None
    if "://" not in text:
        text = "https://" + text if "/" in text else "https://ntfy.sh/" + text
    u = urllib.parse.urlsplit(text)
    path, _, topic = u.path.rstrip("/").rpartition("/")
    if u.scheme not in ("http", "https") or not u.hostname or not re.fullmatch(r"[-_A-Za-z0-9]{1,64}", topic):
        raise ValueError("use a topic name (letters, digits, - and _, up to 64) or a full URL ending in one")
    return f"{u.scheme}://{u.netloc}{path}/", topic


def target_error(text):
    try:
        parse_target(text)
    except ValueError as e:
        return str(e)
    return None


def send(target, title: str, message: str, ok: bool = True, token: str | None = None) -> str | None:
    """Send one message. Returns None on success, else a short reason; never raises."""
    server, topic = target
    body = {"topic": topic, "title": title, "message": message,
            "tags": ["white_check_mark" if ok else "warning"], "priority": 3 if ok else 4}
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        req = urllib.request.Request(server, data=json.dumps(body).encode(), headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=15, context=ssl.create_default_context()) as r:
            r.read()
    except Exception as e:  # noqa: BLE001 - a failed notification must never spoil a finished run
        return f"{type(e).__name__}: {e}"
    return None
