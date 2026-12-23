"""cURL command parser.

Understands the common flags produced by browser "Copy as cURL" and by hand:
-X/--request, -H/--header, -d/--data*, --json, -G/--get, -u/--user, -b/--cookie,
-A/--user-agent, -e/--referer, -F/--form, -I/--head, --url and many no-op flags.
Multiple commands (one per line or separated by ``;`` / ``&&``) are supported.
"""

from __future__ import annotations

import base64
import re
from urllib.parse import urlencode, urlsplit

from backend.core.errors import ParseError
from backend.models.entities import HeaderItem, ImportedRequest
from backend.services.text import detect_body_type, split_url, truncate_body

# Flags that consume the following token as their value.
_VALUE_FLAGS = {
    "-X",
    "--request",
    "-H",
    "--header",
    "-d",
    "--data",
    "--data-raw",
    "--data-binary",
    "--data-ascii",
    "--data-urlencode",
    "--json",
    "-u",
    "--user",
    "-b",
    "--cookie",
    "-A",
    "--user-agent",
    "-e",
    "--referer",
    "-F",
    "--form",
    "--url",
    "-o",
    "--output",
    "-m",
    "--max-time",
    "--connect-timeout",
    "-x",
    "--proxy",
    "--cacert",
    "--capath",
    "--cert",
    "--key",
    "-w",
    "--write-out",
    "--resolve",
    "--retry",
    "-c",
    "--cookie-jar",
    "--interface",
    "--limit-rate",
    "-T",
    "--upload-file",
    "-E",
}

# Flags that take no value.
_SWITCH_FLAGS = {
    "-G",
    "--get",
    "-I",
    "--head",
    "-s",
    "--silent",
    "-S",
    "--show-error",
    "-L",
    "--location",
    "-k",
    "--insecure",
    "-i",
    "--include",
    "-v",
    "--verbose",
    "-f",
    "--fail",
    "-g",
    "--globoff",
    "--compressed",
    "--http1.1",
    "--http2",
    "--http3",
    "-N",
    "--no-buffer",
    "-O",
    "--remote-name",
    "--fail-with-body",
    "-4",
    "-6",
}


def _lex(text: str) -> list[list[str]]:
    """Tokenise shell-like text into commands (lists of tokens)."""
    commands: list[list[str]] = []
    current: list[str] = []
    token: list[str] = []
    in_token = False
    i = 0
    n = len(text)

    def flush_token() -> None:
        nonlocal token, in_token
        if in_token:
            current.append("".join(token))
            token = []
            in_token = False

    def flush_command() -> None:
        nonlocal current
        flush_token()
        if current:
            if not (len(current) == 1 and current[0].lower() in ("$", ">")):
                commands.append(current)
            current = []

    while i < n:
        ch = text[i]
        if ch == "\\" and i + 1 < n and text[i + 1] == "\n":
            i += 2  # line continuation
            continue
        if ch == "\\" and i + 2 < n and text[i + 1] == "\r" and text[i + 2] == "\n":
            i += 3
            continue
        if ch == "\\" and i + 1 < n:
            # Escaped character outside quotes (e.g. it\'s) is taken literally.
            token.append(text[i + 1])
            in_token = True
            i += 2
            continue
        if ch == "$" and i + 1 < n and text[i + 1] == "'":
            # ANSI-C quoting: $'...'
            i += 2
            in_token = True
            buf: list[str] = []
            while i < n and text[i] != "'":
                if text[i] == "\\" and i + 1 < n:
                    esc = text[i + 1]
                    buf.append({"n": "\n", "t": "\t", "r": "\r", "\\": "\\", "'": "'", "0": ""}.get(esc, esc))
                    i += 2
                    continue
                buf.append(text[i])
                i += 1
            i += 1
            token.append("".join(buf))
            continue
        if ch == "'":
            in_token = True
            i += 1
            while i < n and text[i] != "'":
                token.append(text[i])
                i += 1
            i += 1
            continue
        if ch == '"':
            in_token = True
            i += 1
            while i < n and text[i] != '"':
                if text[i] == "\\" and i + 1 < n and text[i + 1] in ('"', "\\", "$", "`", "\n"):
                    if text[i + 1] != "\n":
                        token.append(text[i + 1])
                    i += 2
                    continue
                token.append(text[i])
                i += 1
            i += 1
            continue
        if ch in " \t\r":
            flush_token()
            i += 1
            continue
        if ch in "\n;":
            flush_command()
            i += 1
            continue
        if ch == "&" and i + 1 < n and text[i + 1] == "&":
            flush_command()
            i += 2
            continue
        if ch == "|":
            # Pipes are not supported; treat as a command boundary.
            flush_command()
            i += 1
            continue
        if ch in (">", "<") and not in_token:
            # Redirections and here-docs are not supported by the parser.
            i += 1
            continue
        token.append(ch)
        in_token = True
        i += 1
    flush_command()
    return commands


def _is_curl(token: str) -> bool:
    name = token.replace("\\", "/").rsplit("/", 1)[-1].lower()
    return name in ("curl", "curl.exe")


def _parse_header(raw: str) -> tuple[str, str] | None:
    text = raw.strip()
    if not text:
        return None
    # curl's "Header;" syntax removes a default header; nothing to import.
    if text.endswith(";") and ":" not in text:
        return None
    if ":" not in text:
        return None
    name, value = text.split(":", 1)
    name = name.strip()
    if not name:
        return None
    return name, value.strip()


def _urlencode_pair(raw: str) -> str:
    """Handle curl --data-urlencode forms and return an encoded pair or fragment."""
    text = raw
    if "=" in text and not text.startswith("="):
        key, value = text.split("=", 1)
    elif text.startswith("="):
        key, value = "", text[1:]
    else:
        key, value = "", text
    if key:
        return urlencode([(key, value)])
    return urlencode([("", value)])[1:] if value else ""


def _parse_single(tokens: list[str]) -> ImportedRequest:
    method: str | None = None
    url: str | None = None
    headers: list[HeaderItem] = []
    data_parts: list[str] = []
    form_parts: list[str] = []
    get_mode = False
    json_mode = False
    head_mode = False
    user: str | None = None
    cookie: str | None = None

    i = 1
    while i < len(tokens):
        token = tokens[i]
        flag = token
        inline_value: str | None = None
        if token.startswith("--") and "=" in token:
            flag, inline_value = token.split("=", 1)
        elif token.startswith("-X") and len(token) > 2 and not token.startswith("--"):
            flag, inline_value = "-X", token[2:]

        def take_value() -> str:
            nonlocal i
            if inline_value is not None:
                return inline_value
            if i + 1 >= len(tokens):
                raise ParseError(f"cURL flag '{flag}' is missing its value.")
            i += 1
            return tokens[i]

        if flag in ("-X", "--request"):
            method = take_value().strip().upper()
        elif flag in ("-H", "--header"):
            parsed = _parse_header(take_value())
            if parsed:
                headers.append(HeaderItem(key=parsed[0], value=parsed[1]))
        elif flag in ("-d", "--data", "--data-raw", "--data-binary", "--data-ascii"):
            data_parts.append(take_value())
        elif flag == "--json":
            data_parts.append(take_value())
            json_mode = True
        elif flag == "--data-urlencode":
            raw = take_value()
            encoded = _urlencode_pair(raw)
            if encoded:
                data_parts.append(encoded)
        elif flag in ("-G", "--get"):
            get_mode = True
        elif flag in ("-u", "--user"):
            user = take_value()
        elif flag in ("-b", "--cookie"):
            value = take_value()
            if "=" in value and not value.startswith("@"):
                cookie = value
        elif flag in ("-A", "--user-agent"):
            headers.append(HeaderItem(key="User-Agent", value=take_value()))
        elif flag in ("-e", "--referer"):
            headers.append(HeaderItem(key="Referer", value=take_value()))
        elif flag in ("-F", "--form"):
            raw = take_value()
            if "=" in raw:
                key, value = raw.split("=", 1)
                if not value.startswith("@"):
                    form_parts.append(f"{key}={value}")
        elif flag in ("-I", "--head"):
            head_mode = True
        elif flag == "--url":
            url = take_value()
        elif flag in _VALUE_FLAGS:
            take_value()  # recognised but ignored (timeouts, proxies, output files, ...)
        elif flag in _SWITCH_FLAGS:
            pass
        elif flag.startswith("-") and len(flag) > 1:
            # Combined short switches such as -sS or -kL: ignore.
            pass
        else:
            if url is None:
                url = token
        i += 1

    if not url:
        raise ParseError("cURL command has no URL.")
    if not re.match(r"^https?://", url, re.IGNORECASE):
        if url.startswith("//"):
            url = "https:" + url
        else:
            url = "https://" + url

    body = ""
    body_type = "none"
    final_url = url

    if form_parts:
        body = "&".join(form_parts)
        body_type = "form"
        if not any(h.key.lower() == "content-type" for h in headers):
            headers.append(HeaderItem(key="Content-Type", value="application/x-www-form-urlencoded"))
    elif data_parts:
        joined = "&".join(part for part in data_parts if part)
        if get_mode:
            separator = "&" if "?" in url else "?"
            final_url = f"{url}{separator}{joined}" if joined else url
        else:
            body = truncate_body(joined)
            if json_mode and not any(h.key.lower() == "content-type" for h in headers):
                headers.append(HeaderItem(key="Content-Type", value="application/json"))
                headers.append(HeaderItem(key="Accept", value="application/json"))
            elif not json_mode and not any(h.key.lower() == "content-type" for h in headers):
                if body.lstrip()[:1] in ("{", "["):
                    # curl sends -d with a form content type by default; keep it explicit.
                    headers.append(HeaderItem(key="Content-Type", value="application/x-www-form-urlencoded"))
            body_type = detect_body_type(body, [h.model_dump() for h in headers])  # type: ignore[assignment]

    if user is not None:
        if ":" not in user:
            user = user + ":"
        token_bytes = base64.b64encode(user.encode("utf-8")).decode("ascii")
        headers = [h for h in headers if h.key.lower() != "authorization"]
        headers.append(HeaderItem(key="Authorization", value=f"Basic {token_bytes}"))
    if cookie:
        headers = [h for h in headers if h.key.lower() != "cookie"]
        headers.append(HeaderItem(key="Cookie", value=cookie))

    if method is None:
        method = "POST" if body else ("HEAD" if head_mode else "GET")
    elif head_mode and method == "GET":
        method = "HEAD"

    base_url, query_items = split_url(final_url)
    try:
        path = urlsplit(base_url).path or "/"
    except ValueError:
        path = "/"
    return ImportedRequest(
        name=f"{method} {path}",
        method=method,
        url=base_url,
        headers=headers,
        query=[HeaderItem(**item) for item in query_items],
        body=body,
        body_type=body_type,  # type: ignore[arg-type]
    )


def parse_curl(content: str) -> list[ImportedRequest]:
    """Parse one or more cURL commands from text."""
    commands = _lex(content or "")
    curl_commands = [c for c in commands if c and _is_curl(c[0])]
    if not curl_commands:
        raise ParseError("No cURL commands found. Each command should start with 'curl'.")
    results: list[ImportedRequest] = []
    for index, tokens in enumerate(curl_commands, start=1):
        try:
            results.append(_parse_single(tokens))
        except ParseError as exc:
            raise ParseError(f"cURL command {index}: {exc.message}") from exc
    return results
