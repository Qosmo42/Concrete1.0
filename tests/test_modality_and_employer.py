from __future__ import annotations

import time
from pathlib import Path

import pytest

from vagaxcore.core import posting_guard
from vagaxcore.sources import employer_page, modality


def test_modality_detection_and_negation() -> None:
    assert modality.detect_modality("Desenvolvedor Python - 100% Remoto") == "remoto"
    assert modality.detect_modality("Modelo híbrido (2x presencial / home office)") == "hibrido"
    assert modality.detect_modality("Trabalho presencial em Curitiba") == "presencial"
    assert modality.modality_from_description("Entrevistas presenciais. Vaga 100% remota.") == "remoto"
    assert modality.modality_from_description("Incompatível com teletrabalho. Atuação presencial.") == "presencial"


def test_fill_modality_overrides_unreliable_automatic_remote() -> None:
    job = {
        "source": "Indeed BR",
        "title": "Dev Jr",
        "modality": "remoto",
        "description": "Modalidade de trabalho: Presencial em São Paulo.",
    }
    settled = modality.fill_modality(job)
    assert settled["modality"] == "presencial"
    assert settled["modality_stated"] == "remoto"
    assert settled["modality_from_text"] is True


def test_employer_page_fail_closed_date_promotion(tmp_path: Path) -> None:
    assert employer_page.is_trusted_date_host("empresa.gupy.io", "Acme") is True
    assert employer_page.is_trusted_date_host("careers.acme.com.br", "Acme Tecnologia") is True
    assert employer_page.is_trusted_date_host("indeed.com", "Acme") is False
    assert employer_page.is_trusted_date_host("randomblog.example", "Acme") is False

    html = (
        '<html><script type="application/ld+json">'
        '{"@type":"JobPosting","datePosted":"2026-12-10","validThrough":"2026-12-30","identifier":{"value":"REQ-42"}}'
        '</script></html>'
    )
    meta_trusted = employer_page.read_page_metadata(html, "https://acme.gupy.io/job/123", "Dev Python", company="Acme")
    assert meta_trusted["date_confidence"] == "medium"
    assert meta_trusted["valid_through"] == "2026-12-30"
    assert meta_trusted["requisition_id"] == "REQ-42"

    meta_untrusted = employer_page.read_page_metadata(html, "https://reposter.example/job/1", "Dev Python", company="Acme")
    assert meta_untrusted["date_confidence"] == "low"
    assert meta_untrusted["date_basis"] == "third_party_jsonld"


def test_employer_url_blocks_ssrf_targets() -> None:
    blocked = (
        "http://127.0.0.1/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://localhost:7433/",
        "http://10.0.0.1/internal",
        "http://[::1]/",
        "javascript:alert(1)",
        "https://cadernonacional.com.br/vaga/123",
        "https://guiasaoroque.com.br/empregos/123",
    )
    for url in blocked:
        assert employer_page.is_employer_url(url) is False, f"expected blocked URL: {url}"
    assert employer_page.is_employer_url("https://empresa.gupy.io/job/123") is True


class _FakeResponse:
    def __init__(self, status_code: int, body: bytes = b"", headers: dict[str, str] | None = None) -> None:
        self.status_code = status_code
        self._body = body
        self.headers = headers or {}
        self.encoding = "utf-8"

    def __enter__(self) -> _FakeResponse:
        return self

    def __exit__(self, *args) -> None:
        return None

    def iter_content(self, _chunk_size: int):
        yield self._body


def test_fetch_blocks_non_public_dns_and_ssrf_redirects() -> None:
    calls: list[str] = []

    def fake_get(url: str, **kwargs):
        assert kwargs.get("allow_redirects") is False
        calls.append(url)
        if url == "https://redirect.example/job":
            return _FakeResponse(302, headers={"Location": "http://127.0.0.1/secret"})
        if url == "https://valid-redirect.example/start":
            return _FakeResponse(302, headers={"Location": "https://empresa.gupy.io/job/999"})
        if url == "https://empresa.gupy.io/job/999":
            return _FakeResponse(200, body=b"<html>ok</html>")
        raise AssertionError(f"unexpected URL requested: {url}")

    def private_dns(host: str, _port):
        if host == "rebind.example":
            return [(2, 1, 6, "", ("127.0.0.1", 0))]
        if host == "meta.example":
            return [(2, 1, 6, "", ("169.254.169.254", 0))]
        return [(2, 1, 6, "", ("93.184.216.34", 0))]

    assert employer_page._fetch("https://rebind.example/job", resolver=private_dns, http_get=fake_get) is None
    assert employer_page._fetch("https://meta.example/job", resolver=private_dns, http_get=fake_get) is None
    assert calls == []

    assert employer_page._fetch("https://redirect.example/job", resolver=private_dns, http_get=fake_get) is None
    assert calls == ["https://redirect.example/job"]

    calls.clear()
    body = employer_page._fetch("https://valid-redirect.example/start", resolver=private_dns, http_get=fake_get)
    assert body == "<html>ok</html>"
    assert calls == ["https://valid-redirect.example/start", "https://empresa.gupy.io/job/999"]


def test_modality_ignores_links_and_tags_but_keeps_unfinished_ones() -> None:
    assert modality.modality_from_description("<p>Modelo de trabalho: <b>híbrido</b></p>") == "hibrido"
    assert modality.modality_from_description("Modalidade: [ver](https://example.com/remoto) presencial") == "presencial"
    assert modality.modality_from_description("Salário < 5 mil\nModalidade: remoto") == "remoto"


@pytest.mark.parametrize("piece", ["![", "![](", "<", "<p", "<a"])
def test_unfinished_links_and_tags_do_not_slow_down_reading(piece: str) -> None:
    text = piece * (200_000 // len(piece))
    started = time.perf_counter()
    modality.modality_from_description(text)
    posting_guard.sanitize_text(text)
    # Takes milliseconds; reading again from every piece took tens of seconds.
    assert time.perf_counter() - started < 5
