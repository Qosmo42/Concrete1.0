import json
from unittest import mock

import microlab_tools.client as c


class _Resp:
    def __init__(self, data): self._d = json.dumps(data).encode()
    def read(self): return self._d
    def __enter__(self): return self
    def __exit__(self, *a): return False


def test_payloads():
    seen = []
    def fake(req, timeout):
        seen.append((req.full_url, json.loads(req.data), req.headers["Authorization"]))
        return _Resp([{"ok": True}])
    cl = c.MicroLabClient(token="T")
    with mock.patch("urllib.request.urlopen", fake):
        assert cl.validate_emails("a@b.com, c@d.com") == [{"ok": True}]
        cl.pdf_to_text(["https://x/a.pdf"], page_range="1-2")
        cl.web_page_to_markdown("https://x", chunk_size=1000)
    assert "email-validator-mx-check" in seen[0][0] and seen[0][1]["emails"] == ["a@b.com", "c@d.com"]
    assert seen[1][1] == {"pdfUrls": ["https://x/a.pdf"], "dedupe": True, "pageRange": "1-2"}
    assert seen[2][1]["chunkSize"] == 1000 and seen[2][1]["chunkOverlap"] == 100
    assert seen[0][2] == "Bearer T"


def test_no_token(monkeypatch):
    monkeypatch.delenv("APIFY_API_TOKEN", raising=False); monkeypatch.delenv("APIFY_TOKEN", raising=False)
    try:
        c.MicroLabClient().validate_emails(["a@b.com"]); assert False
    except c.MicroLabError:
        pass
