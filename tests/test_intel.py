"""Testes de inteligência: trackers estáticos e VirusTotal mockado."""

from __future__ import annotations

import hashlib
import io
import json
import urllib.error
import urllib.request
from email.message import Message
from pathlib import Path

import bencodepy
import pytest

from torrscan.cli import main
from torrscan.intel import audit_trackers, query_virustotal
from torrscan.models import TorrentMeta
from torrscan.rules import scan_meta

PIECES = b"\x00" * 20


def _meta(
    *,
    info_hash: str = "a" * 40,
    info_hash_v2: str | None = None,
    announce: tuple[str, ...] = (),
) -> TorrentMeta:
    return TorrentMeta(
        name="filme.mkv",
        info_hash=info_hash,
        total_size=1,
        piece_length=16384,
        announce_urls=announce,
        info_hash_v2=info_hash_v2,
    )


def _build(info: dict, top: dict | None = None) -> bytes:
    payload = {b"info": info}
    if top:
        payload.update(top)
    return bencodepy.encode(payload)


def _safe_info() -> dict:
    return {
        b"name": b"filme.mkv",
        b"length": 1,
        b"piece length": 16384,
        b"pieces": PIECES,
    }


def _write_torrent(tmp_path: Path, *, announce: bytes | None = None) -> tuple[Path, str]:
    info = _safe_info()
    top = {b"announce": announce} if announce else None
    path = tmp_path / "safe.torrent"
    path.write_bytes(_build(info, top))
    digest = hashlib.sha1(bencodepy.encode(info)).hexdigest()
    return path, digest


def _vt_payload(
    *,
    malicious: int = 0,
    suspicious: int = 0,
    undetected: int = 0,
    harmless: int = 0,
    timeout: int = 0,
) -> dict:
    return {
        "data": {
            "attributes": {
                "last_analysis_stats": {
                    "malicious": malicious,
                    "suspicious": suspicious,
                    "undetected": undetected,
                    "harmless": harmless,
                    "timeout": timeout,
                }
            }
        }
    }


class _FakeResponse:
    def __init__(self, payload: object, status: int = 200) -> None:
        self.status = status
        self._body = json.dumps(payload).encode("utf-8")

    def read(self, limit: int = -1) -> bytes:
        if limit is None or limit < 0:
            return self._body
        return self._body[:limit]

    def __enter__(self) -> _FakeResponse:
        return self

    def __exit__(self, *args: object) -> bool:
        return False


def _http_error(url: str, code: int) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(
        url,
        code,
        f"HTTP {code}",
        Message(),
        io.BytesIO(b""),
    )


def test_tracker_audit_http_literal_private() -> None:
    findings = audit_trackers(["http://192.168.1.10:8080/announce"])

    assert {finding.code for finding in findings} == {
        "TRACKER_INSECURE_HTTP",
        "TRACKER_IP_LITERAL",
        "TRACKER_PRIVATE_IP",
    }
    assert all(finding.risk_level == "ATENÇÃO" for finding in findings)
    assert sum(finding.score for finding in findings) == 45


def test_tracker_audit_public_https_and_udp_clean() -> None:
    findings = audit_trackers(
        [
            "https://tracker.example.org/announce",
            "udp://tracker.example.org:6969/announce",
        ]
    )

    assert findings == ()


def test_tracker_audit_http_attenuated_when_https_alternative() -> None:
    findings = audit_trackers(
        [
            "http://tracker.example.org/announce",
            "https://tracker.example.org/announce",
        ]
    )

    http_finding = next(
        finding for finding in findings if finding.code == "TRACKER_INSECURE_HTTP"
    )
    assert http_finding.risk_level == "ATENÇÃO"
    assert http_finding.score == 5


def test_mixed_trackers_official_iso_stays_attention() -> None:
    meta = TorrentMeta(
        name="ubuntu.iso",
        info_hash="a" * 40,
        total_size=1,
        piece_length=0,
        announce_urls=(
            "http://a.example/announce",
            "https://a.example/announce",
            "http://b.example/announce",
            "https://b.example/announce",
        ),
    )

    report = scan_meta(meta)

    assert report.risk_level == "ATENÇÃO"
    assert report.exit_code == 1
    assert report.score == 25
    assert all(finding.risk_level == "ATENÇÃO" for finding in report.findings)


def test_tracker_audit_invalid_scheme_and_url() -> None:
    findings = audit_trackers(
        [
            "ftp://tracker.example.org/announce",
            "http:///announce",
            "http://[::1",
        ]
    )
    codes = [finding.code for finding in findings]

    assert codes.count("TRACKER_INVALID_SCHEME") == 1
    assert codes.count("TRACKER_INVALID_URL") == 2


def test_tracker_audit_private_hosts() -> None:
    findings = audit_trackers(
        [
            "udp://localhost:6969/announce",
            "https://sub.localhost/announce",
        ]
    )

    assert [finding.code for finding in findings] == [
        "TRACKER_PRIVATE_HOST",
        "TRACKER_PRIVATE_HOST",
    ]


def test_tracker_audit_ipv6_loopback() -> None:
    findings = audit_trackers(["udp://[::1]:6969/announce"])

    assert {finding.code for finding in findings} == {
        "TRACKER_IP_LITERAL",
        "TRACKER_PRIVATE_IP",
    }


def test_tracker_audit_duplicates_after_normalization() -> None:
    findings = audit_trackers(
        [
            "HTTPS://Tracker.Example/announce",
            "https://tracker.example/announce/",
        ]
    )

    assert [finding.code for finding in findings] == ["TRACKER_DUPLICATE"]
    assert findings[0].details["duplicate_of"] == "HTTPS://Tracker.Example/announce"


def test_scan_meta_integrates_tracker_audit() -> None:
    report = scan_meta(_meta(announce=("http://tracker.example.org/announce",)))

    assert [finding.code for finding in report.findings] == ["TRACKER_INSECURE_HTTP"]
    assert report.risk_level == "ATENÇÃO"
    assert report.exit_code == 1
    assert report.intel is None


def test_query_virustotal_malicious_and_cache(tmp_path: Path) -> None:
    calls: list[tuple[str, dict[str, str], float]] = []

    def fake_fetch(
        url: str,
        headers: dict[str, str],
        timeout: float,
    ) -> tuple[int, bytes]:
        calls.append((url, headers, timeout))
        payload = _vt_payload(malicious=3, suspicious=1, harmless=10)
        return 200, json.dumps(payload).encode("utf-8")

    cache_path = tmp_path / "vt_cache.json"
    findings, intel = query_virustotal(
        _meta(),
        api_key="super-secret-key",
        timeout=2.5,
        cache_path=cache_path,
        now=1000.0,
        http_get=fake_fetch,
    )

    assert len(calls) == 1
    url, headers, timeout = calls[0]
    assert url == "https://www.virustotal.com/api/v3/files/" + "a" * 40
    assert headers["x-apikey"] == "super-secret-key"
    assert timeout == 2.5

    assert [finding.code for finding in findings] == ["VT_MALICIOUS"]
    assert findings[0].risk_level == "ALTO_RISCO"
    assert findings[0].score == 80
    assert intel.vt_status == "ok"
    assert intel.lookups[0].malicious == 3
    assert intel.lookups[0].suspicious == 1
    assert intel.lookups[0].cached is False
    assert intel.lookups[0].detection_ratio == "4/14"

    cache_text = cache_path.read_text(encoding="utf-8")
    assert "super-secret-key" not in cache_text
    assert "a" * 40 in cache_text


def test_query_virustotal_queries_v1_and_v2_hashes(tmp_path: Path) -> None:
    urls: list[str] = []

    def fake_fetch(
        url: str,
        headers: dict[str, str],
        timeout: float,
    ) -> tuple[int, bytes]:
        urls.append(url)
        payload = _vt_payload(suspicious=2, harmless=3)
        return 200, json.dumps(payload).encode("utf-8")

    meta = _meta(info_hash="a" * 40, info_hash_v2="b" * 64)
    findings, intel = query_virustotal(
        meta,
        api_key="key",
        cache_path=tmp_path / "vt_cache.json",
        http_get=fake_fetch,
        now=10.0,
    )

    assert urls == [
        "https://www.virustotal.com/api/v3/files/" + "a" * 40,
        "https://www.virustotal.com/api/v3/files/" + "b" * 64,
    ]
    assert intel.vt_status == "ok"
    assert [lookup.hash_kind for lookup in intel.lookups] == ["sha1", "sha256"]
    assert [finding.code for finding in findings] == ["VT_SUSPICIOUS", "VT_SUSPICIOUS"]


def test_query_virustotal_404_and_cache_reuse(tmp_path: Path) -> None:
    calls = 0

    def fake_fetch(
        url: str,
        headers: dict[str, str],
        timeout: float,
    ) -> tuple[int, bytes]:
        nonlocal calls
        calls += 1
        return 404, b""

    cache_path = tmp_path / "vt_cache.json"
    findings, intel = query_virustotal(
        _meta(),
        api_key="key",
        cache_path=cache_path,
        now=100.0,
        http_get=fake_fetch,
    )

    assert findings == ()
    assert intel.vt_status == "ok"
    assert intel.lookups[0].status == "not_found"
    assert intel.lookups[0].cached is False

    findings2, intel2 = query_virustotal(
        _meta(),
        api_key="key",
        cache_path=cache_path,
        now=200.0,
        http_get=fake_fetch,
    )

    assert calls == 1
    assert findings2 == ()
    assert intel2.lookups[0].status == "not_found"
    assert intel2.lookups[0].cached is True


def test_query_virustotal_cache_ttl_expires(tmp_path: Path) -> None:
    calls = 0

    def fake_fetch(
        url: str,
        headers: dict[str, str],
        timeout: float,
    ) -> tuple[int, bytes]:
        nonlocal calls
        calls += 1
        payload = _vt_payload(malicious=1, harmless=1)
        return 200, json.dumps(payload).encode("utf-8")

    cache_path = tmp_path / "vt_cache.json"
    kwargs = {
        "api_key": "key",
        "cache_path": cache_path,
        "cache_ttl": 100,
        "http_get": fake_fetch,
    }

    findings1, intel1 = query_virustotal(_meta(), now=1000.0, **kwargs)
    findings2, intel2 = query_virustotal(_meta(), now=1050.0, **kwargs)
    findings3, intel3 = query_virustotal(_meta(), now=1100.0, **kwargs)

    assert calls == 2
    assert findings1[0].code == "VT_MALICIOUS"
    assert findings2[0].code == "VT_MALICIOUS"
    assert findings3[0].code == "VT_MALICIOUS"
    assert intel1.lookups[0].cached is False
    assert intel2.lookups[0].cached is True
    assert intel3.lookups[0].cached is False


def test_query_virustotal_ignores_corrupt_cache(tmp_path: Path) -> None:
    cache_path = tmp_path / "vt_cache.json"
    cache_path.write_text("{corrompido", encoding="utf-8")

    def fake_fetch(
        url: str,
        headers: dict[str, str],
        timeout: float,
    ) -> tuple[int, bytes]:
        payload = _vt_payload(harmless=5)
        return 200, json.dumps(payload).encode("utf-8")

    findings, intel = query_virustotal(
        _meta(),
        api_key="key",
        cache_path=cache_path,
        http_get=fake_fetch,
        now=100.0,
    )

    assert findings == ()
    assert intel.vt_status == "ok"
    assert intel.lookups[0].status == "found"


def test_query_virustotal_429_keeps_offline_verdict(tmp_path: Path) -> None:
    def fake_fetch(
        url: str,
        headers: dict[str, str],
        timeout: float,
    ) -> tuple[int, bytes]:
        return 429, b""

    cache_path = tmp_path / "vt_cache.json"
    findings, intel = query_virustotal(
        _meta(),
        api_key="key",
        cache_path=cache_path,
        http_get=fake_fetch,
        now=100.0,
    )

    assert findings == ()
    assert intel.vt_status == "error"
    assert intel.lookups[0].status == "rate_limited"
    assert any("429" in warning for warning in intel.warnings)
    assert not cache_path.exists()


def test_query_virustotal_network_failure(tmp_path: Path) -> None:
    def fake_fetch(
        url: str,
        headers: dict[str, str],
        timeout: float,
    ) -> tuple[int, bytes]:
        raise urllib.error.URLError("timeout simulado")

    findings, intel = query_virustotal(
        _meta(),
        api_key="super-secret-key",
        cache_path=tmp_path / "vt_cache.json",
        http_get=fake_fetch,
    )

    assert findings == ()
    assert intel.vt_status == "error"
    assert intel.lookups[0].status == "error"
    assert any("falha de rede" in warning for warning in intel.warnings)
    assert "super-secret-key" not in repr(intel)


def test_query_virustotal_missing_key_skips_network(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    monkeypatch.delenv("VT_API_KEY", raising=False)
    called = False

    def fake_fetch(
        url: str,
        headers: dict[str, str],
        timeout: float,
    ) -> tuple[int, bytes]:
        nonlocal called
        called = True
        return 200, b"{}"

    findings, intel = query_virustotal(
        _meta(),
        cache_path=tmp_path / "vt_cache.json",
        http_get=fake_fetch,
    )

    assert findings == ()
    assert called is False
    assert intel.vt_status == "missing_key"
    assert intel.warnings
    assert "VT_API_KEY" in intel.warnings[0]


def test_cli_default_and_strict_offline_never_use_network(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    def forbidden(*args: object, **kwargs: object) -> object:
        raise AssertionError("chamada de rede inesperada")

    monkeypatch.setenv("VT_API_KEY", "fake-key")
    monkeypatch.setattr(urllib.request, "urlopen", forbidden)
    path, _ = _write_torrent(tmp_path)

    code = main([str(path), "--json"])
    payload = json.loads(capsys.readouterr().out)
    assert code == 0
    assert "intel" not in payload
    assert payload["findings"] == []

    code = main([str(path), "--strict-offline", "--json"])
    payload = json.loads(capsys.readouterr().out)
    assert code == 0
    assert "intel" not in payload


def test_cli_vt_and_strict_offline_conflict(tmp_path: Path, capsys) -> None:
    path, _ = _write_torrent(tmp_path)

    code = main([str(path), "--vt", "--strict-offline"])
    captured = capsys.readouterr()

    assert code == 3
    assert captured.err


def test_cli_vt_missing_key_json(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.delenv("VT_API_KEY", raising=False)
    monkeypatch.setenv("TORRSCAN_CACHE_DIR", str(tmp_path))

    def forbidden(*args: object, **kwargs: object) -> object:
        raise AssertionError("chamada de rede inesperada")

    monkeypatch.setattr(urllib.request, "urlopen", forbidden)
    path, _ = _write_torrent(tmp_path)

    code = main([str(path), "--vt", "--json"])
    payload = json.loads(capsys.readouterr().out)

    assert code == 0
    assert payload["ok"] is True
    assert payload["findings"] == []
    assert payload["intel"]["vt_enabled"] is True
    assert payload["intel"]["vt_status"] == "missing_key"
    assert payload["intel"]["lookups"] == []
    assert payload["intel"]["warnings"]


def test_cli_vt_malicious_mocked_json_and_rich(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setenv("VT_API_KEY", "test-secret-key")
    monkeypatch.setenv("TORRSCAN_CACHE_DIR", str(tmp_path / "cache"))
    requests: list[urllib.request.Request] = []

    def fake_urlopen(request: urllib.request.Request, timeout: float = 0) -> _FakeResponse:
        requests.append(request)
        return _FakeResponse(_vt_payload(malicious=2, harmless=5))

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    path, info_hash = _write_torrent(tmp_path)

    code = main([str(path), "--vt", "--json"])
    out = capsys.readouterr().out
    payload = json.loads(out)

    assert code == 2
    assert payload["exit_code"] == 2
    assert payload["risk_level"] == "ALTO_RISCO"
    assert payload["score"] == 80
    assert payload["ok"] is True
    assert "VT_MALICIOUS" in [finding["rule_id"] for finding in payload["findings"]]
    assert payload["intel"]["vt_status"] == "ok"
    lookup = payload["intel"]["lookups"][0]
    assert lookup["status"] == "found"
    assert lookup["malicious"] == 2
    assert lookup["hash_kind"] == "sha1"
    assert "test-secret-key" not in out

    assert len(requests) == 1
    request = requests[0]
    assert request.get_method() == "GET"
    assert request.full_url == "https://www.virustotal.com/api/v3/files/" + info_hash
    assert request.data is None
    assert ".torrent" not in request.full_url
    header_map = {key.lower(): value for key, value in request.header_items()}
    assert header_map["x-apikey"] == "test-secret-key"

    cache_text = (tmp_path / "cache" / "vt_cache.json").read_text(encoding="utf-8")
    assert "test-secret-key" not in cache_text

    code_text = main([str(path), "--vt"])
    out_text = capsys.readouterr().out
    assert code_text == 2
    assert "VirusTotal" in out_text
    assert "VT_MALICIOUS" in out_text
    assert "ALTO_RISCO" in out_text
    assert "test-secret-key" not in out_text


def test_cli_vt_404_and_429_keep_exit_code(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setenv("VT_API_KEY", "test-key")
    monkeypatch.setenv("TORRSCAN_CACHE_DIR", str(tmp_path / "cache404"))
    path, _ = _write_torrent(tmp_path)

    def not_found(request: urllib.request.Request, timeout: float = 0) -> _FakeResponse:
        raise _http_error(request.full_url, 404)

    monkeypatch.setattr(urllib.request, "urlopen", not_found)
    code = main([str(path), "--vt", "--json"])
    payload = json.loads(capsys.readouterr().out)
    assert code == 0
    assert payload["findings"] == []
    assert payload["intel"]["vt_status"] == "ok"
    assert payload["intel"]["lookups"][0]["status"] == "not_found"

    monkeypatch.setenv("TORRSCAN_CACHE_DIR", str(tmp_path / "cache429"))

    def rate_limited(request: urllib.request.Request, timeout: float = 0) -> _FakeResponse:
        raise _http_error(request.full_url, 429)

    monkeypatch.setattr(urllib.request, "urlopen", rate_limited)
    code = main([str(path), "--vt", "--json"])
    payload = json.loads(capsys.readouterr().out)
    assert code == 0
    assert payload["findings"] == []
    assert payload["intel"]["vt_status"] == "error"
    assert payload["intel"]["lookups"][0]["status"] == "rate_limited"
    assert any("429" in warning for warning in payload["intel"]["warnings"])
