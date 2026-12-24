"""Testes da CLI do torrscan."""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import bencodepy

from torrscan import __version__, cli
from torrscan.cli import main

PIECES = b"\x00" * 20


def _build(info: dict, top: dict | None = None) -> bytes:
    payload = {b"info": info}
    if top:
        payload.update(top)
    return bencodepy.encode(payload)


def _safe_torrent() -> bytes:
    info = {
        b"name": b"filme.mkv",
        b"length": 1024,
        b"piece length": 16384,
        b"pieces": PIECES,
    }
    return _build(info)


def _high_risk_torrent() -> bytes:
    info = {
        b"name": b"pacote",
        b"piece length": 16384,
        b"pieces": PIECES,
        b"files": [{b"length": 10, b"path": [b"setup.exe"]}],
    }
    return _build(info)


def _attention_torrent() -> bytes:
    info = {
        b"name": b"disco.iso",
        b"length": 10,
        b"piece length": 16384,
        b"pieces": PIECES,
    }
    return _build(info)


def _write(tmp_path: Path, name: str, data: bytes) -> Path:
    path = tmp_path / name
    path.write_bytes(data)
    return path


def test_text_output_safe(tmp_path: Path, capsys) -> None:
    info = {
        b"name": b"filme.mkv",
        b"length": 1024,
        b"piece length": 16384,
        b"pieces": PIECES,
    }
    path = _write(tmp_path, "safe.torrent", _build(info))
    info_hash = hashlib.sha1(bencodepy.encode(info)).hexdigest()

    code = main([str(path)])
    out = capsys.readouterr().out

    assert code == 0
    assert "torrscan" in out
    assert "filme.mkv" in out
    assert info_hash in out
    assert "SEGURO" in out
    assert "modo strict-offline" in out
    assert "Nenhum achado suspeito." in out


def test_strict_offline_flag_remains_compatible(tmp_path: Path, capsys) -> None:
    path = _write(tmp_path, "safe.torrent", _safe_torrent())

    code = main([str(path), "--strict-offline"])
    out = capsys.readouterr().out

    assert code == 0
    assert "modo strict-offline" in out


def test_text_output_high_risk(tmp_path: Path, capsys) -> None:
    path = _write(tmp_path, "risky.torrent", _high_risk_torrent())

    code = main([str(path)])
    out = capsys.readouterr().out

    assert code == 2
    assert "ALTO_RISCO" in out
    assert "EXECUTABLE_FILE" in out
    assert "setup.exe" in out


def test_text_output_attention(tmp_path: Path, capsys) -> None:
    path = _write(tmp_path, "iso.torrent", _attention_torrent())

    code = main([str(path)])
    out = capsys.readouterr().out

    assert code == 1
    assert "ATENÇÃO" in out
    assert "DISK_IMAGE" in out


def test_json_output_is_deterministic(tmp_path: Path, capsys) -> None:
    data = _safe_torrent()
    path = _write(tmp_path, "safe.torrent", data)

    code1 = main([str(path), "--json"])
    out1 = capsys.readouterr().out
    code2 = main([str(path), "--json"])
    out2 = capsys.readouterr().out

    assert code1 == code2 == 0
    assert out1 == out2

    payload = json.loads(out1)
    assert payload["tool"] == "torrscan"
    assert payload["version"] == __version__
    assert payload["ok"] is True
    assert payload["exit_code"] == 0
    assert payload["risk_level"] == "SEGURO"
    assert payload["score"] == 0
    assert payload["error"] is None
    assert payload["torrent"]["name"] == "filme.mkv"
    assert payload["torrent"]["total_size"] == 1024
    assert payload["findings"] == []


def test_json_output_high_risk(tmp_path: Path, capsys) -> None:
    path = _write(tmp_path, "risky.torrent", _high_risk_torrent())

    code = main([str(path), "--json"])
    payload = json.loads(capsys.readouterr().out)

    assert code == 2
    assert payload["exit_code"] == 2
    assert payload["ok"] is True
    assert payload["risk_level"] == "ALTO_RISCO"
    assert payload["score"] == 55
    assert [finding["rule_id"] for finding in payload["findings"]] == [
        "EXECUTABLE_FILE"
    ]
    assert payload["findings"][0]["path"] == "setup.exe"


def test_corrupted_file_json_error(tmp_path: Path, capsys) -> None:
    path = _write(tmp_path, "broken.torrent", b"not bencode")

    code = main([str(path), "--json"])
    payload = json.loads(capsys.readouterr().out)

    assert code == 3
    assert payload["ok"] is False
    assert payload["exit_code"] == 3
    assert payload["risk_level"] is None
    assert payload["torrent"] is None
    assert payload["findings"] == []
    assert payload["error"]


def test_corrupted_file_text_error(tmp_path: Path, capsys) -> None:
    path = _write(tmp_path, "broken.torrent", b"not bencode")

    code = main([str(path)])
    out = capsys.readouterr().out

    assert code == 3
    assert "ERRO" in out
    assert "exit 3" in out


def test_missing_path_is_usage_error(monkeypatch, capsys) -> None:
    monkeypatch.setattr(cli, "_is_interactive_tty", lambda: False)

    code = main([])
    captured = capsys.readouterr()

    assert code == 3
    assert captured.err.strip()


def test_invalid_max_bytes_is_usage_error(tmp_path: Path, capsys) -> None:
    path = _write(tmp_path, "safe.torrent", _safe_torrent())

    assert main([str(path), "--max-bytes", "0"]) == 3
    assert main([str(path), "--max-bytes", "abc"]) == 3
    assert capsys.readouterr().err.strip()


def test_max_bytes_limit_enforced(tmp_path: Path, capsys) -> None:
    data = _safe_torrent()
    path = _write(tmp_path, "safe.torrent", data)

    code = main([str(path), "--max-bytes", str(len(data) - 1), "--json"])
    payload = json.loads(capsys.readouterr().out)

    assert code == 3
    assert payload["exit_code"] == 3
    assert "limite" in payload["error"]


def test_custom_max_bytes_accepts_file(tmp_path: Path, capsys) -> None:
    data = _safe_torrent()
    path = _write(tmp_path, "safe.torrent", data)

    code = main([str(path), "--max-bytes", str(len(data)), "--json"])
    capsys.readouterr()

    assert code == 0


def test_version(capsys) -> None:
    code = main(["--version"])
    out = capsys.readouterr().out

    assert code == 0
    assert f"torrscan {__version__}" in out


def test_help(capsys) -> None:
    code = main(["--help"])
    out = capsys.readouterr().out

    assert code == 0
    assert "usage:" in out
    assert "--json" in out
    assert "--max-bytes" in out


def test_missing_file_json_error(tmp_path: Path, capsys) -> None:
    missing = tmp_path / "nao_existe.torrent"

    code = main([str(missing), "--json"])
    payload = json.loads(capsys.readouterr().out)

    assert code == 3
    assert payload["ok"] is False
    assert payload["exit_code"] == 3
    assert payload["risk_level"] is None
    assert payload["torrent"] is None
    assert payload["error"]


def test_directory_path_error(tmp_path: Path, capsys) -> None:
    code = main([str(tmp_path)])
    out = capsys.readouterr().out

    assert code == 3
    assert "ERRO" in out


def test_text_and_json_agree_on_verdict(tmp_path: Path, capsys) -> None:
    path = _write(tmp_path, "risky.torrent", _high_risk_torrent())

    code_json = main([str(path), "--json"])
    payload = json.loads(capsys.readouterr().out)

    code_text = main([str(path)])
    out = capsys.readouterr().out

    assert code_json == code_text == payload["exit_code"] == 2
    assert payload["risk_level"] in out
    assert str(payload["score"]) in out
    for finding in payload["findings"]:
        assert finding["rule_id"] in out
        assert finding["path"] in out


def test_markup_in_path_is_not_interpreted(tmp_path: Path, capsys) -> None:
    info = {
        b"name": b"pacote",
        b"piece length": 16384,
        b"pieces": PIECES,
        b"files": [{b"length": 1, b"path": [b"[red]evil.exe"]}],
    }
    path = _write(tmp_path, "markup.torrent", _build(info))

    code = main([str(path)])
    out = capsys.readouterr().out

    assert code == 2
    assert "[red]evil.exe" in out


def test_tui_without_tty_falls_back_without_crash(monkeypatch, capsys) -> None:
    monkeypatch.setattr(cli, "_is_interactive_tty", lambda: False)

    code = main(["--tui"])
    captured = capsys.readouterr()

    assert code == 3
    assert "TTY" in captured.err


def test_tui_without_textual_falls_back_without_crash(
    monkeypatch, capsys
) -> None:
    monkeypatch.setattr(cli, "_is_interactive_tty", lambda: True)
    monkeypatch.setitem(sys.modules, "torrscan.tui", None)

    code = main(["--tui"])
    captured = capsys.readouterr()

    assert code == 3
    assert "textual" in captured.err


def test_tui_with_path_without_tty_scans_cli_fallback(
    tmp_path: Path, monkeypatch, capsys
) -> None:
    monkeypatch.setattr(cli, "_is_interactive_tty", lambda: False)
    path = _write(tmp_path, "safe.torrent", _safe_torrent())

    code = main([str(path), "--tui"])
    captured = capsys.readouterr()

    assert code == 0
    assert "filme.mkv" in captured.out
    assert "SEGURO" in captured.out


def test_tui_with_json_preserves_json_output(
    tmp_path: Path, monkeypatch, capsys
) -> None:
    def _fail_tui(*_args, **_kwargs):
        raise AssertionError("TUI não deveria abrir no modo --json")

    monkeypatch.setattr(cli, "_launch_tui", _fail_tui)
    path = _write(tmp_path, "safe.torrent", _safe_torrent())

    code = main([str(path), "--json", "--tui"])
    payload = json.loads(capsys.readouterr().out)

    assert code == 0
    assert payload["ok"] is True
    assert payload["risk_level"] == "SEGURO"


def test_tui_with_json_without_path_is_usage_error(
    monkeypatch, capsys
) -> None:
    monkeypatch.setattr(cli, "_launch_tui", lambda *_a, **_k: None)

    code = main(["--tui", "--json"])
    captured = capsys.readouterr()

    assert code == 3
    assert captured.err.strip()


def test_tui_selected_path_exit_code_is_propagated(
    monkeypatch, capsys
) -> None:
    monkeypatch.setattr(cli, "_launch_tui", lambda *_a, **_k: 2)

    code = main(["--tui"])
    captured = capsys.readouterr()

    assert code == 2
    assert captured.out == ""


def test_default_without_path_opens_tui(monkeypatch, capsys) -> None:
    calls: list[dict[str, object]] = []

    def _fake_launch(start_dir, *, mode, max_bytes):
        calls.append(
            {"start_dir": start_dir, "mode": mode, "max_bytes": max_bytes}
        )
        return 2

    monkeypatch.setattr(cli, "_launch_tui", _fake_launch)

    code = main([])
    captured = capsys.readouterr()

    assert code == 2
    assert captured.out == ""
    assert calls == [
        {
            "start_dir": None,
            "mode": "strict-offline",
            "max_bytes": cli.DEFAULT_MAX_SIZE,
        }
    ]


def test_default_without_tty_falls_back_to_usage_error(
    monkeypatch, capsys
) -> None:
    monkeypatch.setattr(cli, "_is_interactive_tty", lambda: False)

    code = main([])
    captured = capsys.readouterr()

    assert code == 3
    assert "TTY" in captured.err
    assert "caminho .torrent" in captured.err


def test_default_without_textual_falls_back_to_usage_error(
    monkeypatch, capsys
) -> None:
    monkeypatch.setattr(cli, "_is_interactive_tty", lambda: True)
    monkeypatch.setitem(sys.modules, "torrscan.tui", None)

    code = main([])
    captured = capsys.readouterr()

    assert code == 3
    assert "textual" in captured.err
    assert "caminho .torrent" in captured.err


def test_default_with_path_does_not_open_tui(
    tmp_path: Path, monkeypatch, capsys
) -> None:
    def _fail_tui(*_args, **_kwargs):
        raise AssertionError("TUI não deveria abrir quando um caminho é dado")

    monkeypatch.setattr(cli, "_launch_tui", _fail_tui)
    path = _write(tmp_path, "safe.torrent", _safe_torrent())

    code = main([str(path)])
    out = capsys.readouterr().out

    assert code == 0
    assert "filme.mkv" in out
    assert "SEGURO" in out


def test_json_without_path_does_not_open_tui(
    monkeypatch, capsys
) -> None:
    def _fail_tui(*_args, **_kwargs):
        raise AssertionError("TUI não deveria abrir no modo --json")

    monkeypatch.setattr(cli, "_launch_tui", _fail_tui)

    code = main(["--json"])
    captured = capsys.readouterr()

    assert code == 3
    assert captured.err.strip()


def test_no_tui_without_path_is_usage_error(
    monkeypatch, capsys
) -> None:
    def _fail_tui(*_args, **_kwargs):
        raise AssertionError("TUI não deveria abrir com --no-tui")

    monkeypatch.setattr(cli, "_launch_tui", _fail_tui)

    code = main(["--no-tui"])
    captured = capsys.readouterr()

    assert code == 3
    assert captured.err.strip()


def test_no_tui_flags_scan_path_with_classic_cli(
    tmp_path: Path, monkeypatch, capsys
) -> None:
    def _fail_tui(*_args, **_kwargs):
        raise AssertionError("TUI não deveria abrir com as flags de CLI")

    monkeypatch.setattr(cli, "_launch_tui", _fail_tui)
    path = _write(tmp_path, "safe.torrent", _safe_torrent())

    for flag in ("--no-tui", "--cli"):
        code = main([str(path), flag])
        out = capsys.readouterr().out

        assert code == 0
        assert "filme.mkv" in out
        assert "modo strict-offline" in out


def test_help_mentions_tui(capsys) -> None:
    code = main(["--help"])
    out = capsys.readouterr().out

    assert code == 0
    assert "--tui" in out
    assert "--no-tui" in out
    assert "--cli" in out


def test_text_output_has_report_blocks_in_order(
    tmp_path: Path, capsys
) -> None:
    path = _write(tmp_path, "safe.torrent", _safe_torrent())

    code = main([str(path)])
    out = capsys.readouterr().out

    assert code == 0
    positions = [
        out.index(title)
        for title in (
            "INFORMAÇÕES",
            "AVALIAÇÃO DE SEGURANÇA",
            "ACHADOS",
            "RESUMO",
        )
    ]
    assert positions == sorted(positions)
