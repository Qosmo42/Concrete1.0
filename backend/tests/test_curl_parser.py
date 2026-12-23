"""cURL parsing."""

from __future__ import annotations

import base64

import pytest

from backend.core.errors import ParseError
from backend.services.importer import detect_kind
from backend.services.parsers.curl import parse_curl
from backend.tests.conftest import EXAMPLES


def test_parse_example_curl_file(example):
    items = parse_curl(example("curls.txt"))
    assert len(items) == 4

    simple = items[0]
    assert simple.method == "GET"
    assert simple.url == "https://api.posts.example.test/posts"
    assert [(q.key, q.value) for q in simple.query] == [("userId", "1")]

    post = items[1]
    assert post.method == "POST"
    headers = {h.key: h.value for h in post.headers}
    assert headers["Authorization"] == "Bearer post-demo-token"
    assert headers["Content-Type"] == "application/json"
    assert post.body_type == "json"
    assert '{"title":"Hello APIXTRACT"' in post.body

    oauth = items[2]
    assert oauth.method == "POST"
    expected = base64.b64encode(b"demo-client:demo-secret").decode()
    assert {h.key: h.value for h in oauth.headers}["Authorization"] == f"Basic {expected}"
    assert oauth.body_type == "form"
    assert "grant_type=client_credentials" in oauth.body

    search = items[3]
    assert search.method == "GET"
    assert search.body_type == "none"
    assert search.url == "https://api.posts.example.test/search"
    assert [(q.key, q.value) for q in search.query] == [("q", "hello world"), ("limit", "5")]


def test_flags_and_quoting():
    command = r'''curl -sS -XPOST "https://api.example.test/items" \
  -H 'X-Note: it'\''s fine' \
  -H "X-Quote: \"quoted\"" \
  --json '{"name":"Widget"}' \
  --compressed -o /tmp/out.json'''
    items = parse_curl(command)
    assert len(items) == 1
    item = items[0]
    assert item.method == "POST"
    headers = {h.key: h.value for h in item.headers}
    assert headers["X-Note"] == "it's fine"
    assert headers["X-Quote"] == '"quoted"'
    assert headers["Content-Type"] == "application/json"
    assert item.body_type == "json"
    assert item.body == '{"name":"Widget"}'


def test_head_cookie_user_agent_and_inline_flags():
    command = (
        "curl -I 'https://api.example.test/status' -A 'Agent/1.0' -b 'sid=abc; theme=dark' "
        "-e 'https://ref.example.test/'"
    )
    item = parse_curl(command)[0]
    headers = {h.key: h.value for h in item.headers}
    assert item.method == "HEAD"
    assert headers["User-Agent"] == "Agent/1.0"
    assert headers["Cookie"] == "sid=abc; theme=dark"
    assert headers["Referer"] == "https://ref.example.test/"


def test_multiple_commands_separated_by_newlines_and_operators():
    text = "curl https://a.example.test/one && curl -X DELETE https://a.example.test/two\ncurl https://a.example.test/three; echo done"
    items = parse_curl(text)
    assert [(item.method, item.url) for item in items] == [
        ("GET", "https://a.example.test/one"),
        ("DELETE", "https://a.example.test/two"),
        ("GET", "https://a.example.test/three"),
    ]


def test_url_without_scheme_gets_https():
    item = parse_curl("curl example.test/path")[0]
    assert item.url == "https://example.test/path"


@pytest.mark.parametrize(
    "text",
    ["", "wget https://example.test", "echo hello", "curl", "curl -X GET", "curl -X"],
)
def test_invalid_curl_raises(text):
    with pytest.raises(ParseError):
        parse_curl(text)


def test_detect_kind_curl():
    content = (EXAMPLES / "curls.txt").read_text(encoding="utf-8")
    assert detect_kind("curls.txt", content) == "curl"
    assert detect_kind("pasted.txt", "curl -X POST https://api.example.test/x -d 'a=1'") == "curl"
