"""Testes do reporter (rich e JSON)."""

from __future__ import annotations

import json
import re
from io import StringIO

from rich.console import Console

from torrscan import __version__
from torrscan.models import Finding, ScanReport, TorrentFileEntry, TorrentMeta
from torrscan.reporter import (
    _score_bar,
    format_size,
    render_report,
    report_to_dict,
    report_to_json,
    risk_badge,
    truncate_hash,
    truncate_path,
    truncate_target,
)
from torrscan.rules import scan_meta


class _Utf8StringIO(StringIO):
    encoding = "utf-8"


class _Cp1252StringIO(StringIO):
    encoding = "cp1252"


def _console(width: int, *, no_color: bool = False) -> tuple[Console, StringIO]:
    buffer = _Utf8StringIO()
    console = Console(
        file=buffer,
        width=width,
        force_terminal=False,
        color_system=None,
        no_color=no_color,
        legacy_windows=False,
    )
    return console, buffer


def _ansi_codes(text: str) -> set[int]:
    return {
        int(part)
        for sequence in re.findall(r"\x1b\[([0-9;]*)m", text)
        for part in sequence.split(";")
        if part
    }


def _assert_closed_panel_boxes(text: str, titles: tuple[str, ...]) -> None:
    lines = [line.rstrip() for line in text.splitlines()]
    for title in titles:
        title_line = next(line for line in lines if title in line)
        assert title_line.startswith(("┌", "+")) and title_line.endswith(("┐", "+"))

    box_lines = [line for line in lines if line.startswith(("┌", "└", "│", "+", "|"))]
    assert box_lines
    for line in box_lines:
        closed_top = line.startswith(("┌", "+")) and line.endswith(("┐", "+"))
        closed_bottom = line.startswith(("└", "+")) and line.endswith(("┘", "+"))
        closed_side = line.startswith(("│", "|")) and line.endswith(("│", "|"))
        assert closed_top or closed_bottom or closed_side


def _long_path_meta() -> TorrentMeta:
    path = "downloads/" * 20 + "setup.exe"
    entry = TorrentFileEntry(path=path, length=100)
    return TorrentMeta(
        name="pacote",
        info_hash="a" * 40,
        total_size=100,
        piece_length=16384,
        pieces=1,
        files=(entry,),
    )


def test_format_size() -> None:
    assert format_size(0) == "0 B"
    assert format_size(1023) == "1023 B"
    assert format_size(1024) == "1.0 KiB"
    assert format_size(1536) == "1.5 KiB"
    assert format_size(1024**2) == "1.0 MiB"
    assert format_size(10 * 1024**2) == "10.0 MiB"


def test_truncate_path() -> None:
    assert truncate_path("curto.txt") == "curto.txt"

    long_path = "pasta/" * 10 + "dropper.exe"
    shortened = truncate_path(long_path, 24)

    assert len(shortened) == 24
    assert "..." in shortened
    assert shortened.endswith("dropper.exe")
    assert truncate_path(long_path, 3) == long_path[:3]


def test_truncate_hash_preserves_prefix_and_suffix() -> None:
    full_hash = "abcdef" + "0" * 28 + "123456"
    shortened = truncate_hash(full_hash)

    assert len(shortened) == 27
    assert "..." in shortened
    assert shortened.startswith("abcdef000000")
    assert shortened.endswith("123456")
    assert truncate_hash("abc") == "abc"


def test_truncate_target_preserves_domain_port_and_extension() -> None:
    url = "http://tracker.example.org:8080/announce/very/long/path"
    shortened_url = truncate_target(url, 28)

    assert len(shortened_url) <= 28
    assert "tracker.example.org:8080" in shortened_url
    assert "..." in shortened_url

    path = "downloads/" * 10 + "arquivo_muito_longo.exe"
    shortened_path = truncate_target(path, 24)

    assert len(shortened_path) <= 24
    assert shortened_path.endswith(".exe")
    assert "..." in shortened_path
    assert truncate_target("curto.iso") == "curto.iso"


def test_render_wide_layout_has_panels_and_summary() -> None:
    report = scan_meta(_long_path_meta())

    console, buffer = _console(100)
    render_report(report, console=console)
    text = buffer.getvalue()

    assert "INFORMAÇÕES" in text
    assert "AVALIAÇÃO DE SEGURANÇA" in text
    assert "ACHADOS" in text
    assert "RESUMO" in text
    assert not any(
        "INFORMAÇÕES" in line and "AVALIAÇÃO DE SEGURANÇA" in line
        for line in text.splitlines()
    )
    assert "██████░░░░" in text
    assert f"torrscan v{__version__}" in text
    assert "modo strict-offline" in text
    assert "motor estático" in text
    assert "estado ok" in text
    assert "Nome" in text
    assert "Tamanho" in text
    assert "Arquivos" in text
    assert "Hash" in text
    assert "a" * 40 in text
    assert "aaaaaaaaaaaa...aaaaaaaaaaaa" not in text
    assert "Protocolo" in text
    assert "55 / 100" in text
    assert "██████░░░░" in text
    assert "Nível" in text
    assert "Exit" in text
    assert "1 achado(s)" in text
    assert "Estado" in text
    assert "crítico" in text
    assert "setup.exe" in text
    assert "1 arquivo(s) (múltiplos)" in text
    _assert_closed_panel_boxes(
        text,
        (
            "INFORMAÇÕES",
            "AVALIAÇÃO DE SEGURANÇA",
            "ACHADOS",
            "RESUMO",
        ),
    )
    assert all(len(line) <= 100 for line in text.splitlines())


def test_render_mode_is_shown_in_header() -> None:
    report = scan_meta(_long_path_meta())

    console, buffer = _console(100)
    render_report(report, console=console, mode="strict-offline")
    text = buffer.getvalue()

    assert "modo strict-offline" in text
    assert "motor estático" in text


def test_render_narrow_fallback_is_clean() -> None:
    report = scan_meta(_long_path_meta())

    console, buffer = _console(60)
    render_report(report, console=console)
    text = buffer.getvalue()

    assert f"torrscan v{__version__}" in text
    assert "[ INFORMAÇÕES ]" in text
    assert "[ AVALIAÇÃO DE SEGURANÇA ]" in text
    assert "[ ACHADOS ]" in text
    assert "[ RESUMO ]" in text
    assert "ALTO_RISCO" in text
    assert "EXECUTABLE_FILE" in text
    assert "a" * 40 in text
    assert "1 achado(s)" in text
    assert "1 achado(s) · risco ALTO_RISCO · score 55/100 · exit 2" in text
    assert "██████░░░░" in text
    assert "######----" not in text
    assert all(len(line) <= 60 for line in text.splitlines())
    assert not any(line.startswith("#####") for line in text.splitlines())
    assert not any(
        "[ INFORMAÇÕES ]" in line and "[ AVALIAÇÃO DE SEGURANÇA ]" in line
        for line in text.splitlines()
    )


def test_render_no_color_keeps_layout_without_ansi() -> None:
    report = scan_meta(_long_path_meta())

    buffer = _Utf8StringIO()
    console = Console(
        file=buffer,
        width=100,
        force_terminal=True,
        color_system="standard",
        no_color=True,
        legacy_windows=False,
    )
    render_report(report, console=console)
    text = buffer.getvalue()

    assert "\x1b[" not in text
    assert "INFORMAÇÕES" in text
    assert "AVALIAÇÃO DE SEGURANÇA" in text
    assert "ACHADOS" in text
    assert "RESUMO" in text
    assert not any(
        "INFORMAÇÕES" in line and "AVALIAÇÃO DE SEGURANÇA" in line
        for line in text.splitlines()
    )
    assert "------" in text
    assert "Nenhum" not in text
    assert all(len(line) <= 100 for line in text.splitlines())


def test_risk_badge_and_bar_are_flat_and_red_for_attention() -> None:
    badge = risk_badge("ATENÇÃO")
    assert "#FF3030" in badge.style
    assert " on " not in badge.style

    bar = _score_bar(55)
    assert bar == "██████░░░░"
    assert "######----" not in bar


def test_render_uses_color_when_enabled() -> None:
    report = scan_meta(_long_path_meta())

    buffer = _Utf8StringIO()
    console = Console(
        file=buffer,
        width=100,
        force_terminal=True,
        color_system="standard",
        legacy_windows=False,
    )
    render_report(report, console=console)
    text = buffer.getvalue()

    assert "\x1b[" in text
    assert "torrscan" in text
    assert "ALTO_RISCO" in text


def test_render_palette_uses_neutral_green_and_red_only() -> None:
    meta = TorrentMeta(
        name="disco.iso",
        info_hash="a" * 40,
        total_size=1,
        piece_length=0,
    )
    report = scan_meta(meta)
    assert report.risk_level == "ATENÇÃO"

    buffer = _Utf8StringIO()
    console = Console(
        file=buffer,
        width=100,
        force_terminal=True,
        color_system="standard",
        legacy_windows=False,
    )
    render_report(report, console=console)
    codes = _ansi_codes(buffer.getvalue())

    forbidden = {33, 43, 93, 103, 36, 46, 96, 106, 35, 45, 95, 105, 34, 44, 94, 104}
    assert codes.isdisjoint(forbidden)
    assert codes & {31, 41, 91, 101}
    assert codes & {32, 42, 92, 102}


def test_render_findings_url_target_keeps_domain_and_port() -> None:
    meta = TorrentMeta(
        name="pacote",
        info_hash="a" * 40,
        total_size=100,
        piece_length=16384,
    )
    url = "http://tracker.example.org:8080/announce/very/long/path"
    finding = Finding(
        code="TRACKER_HTTP",
        message="tracker HTTP suspeito",
        risk_level="ATENÇÃO",
        score=15,
        details={"url": url},
    )
    report = ScanReport(
        torrent_path="pacote.torrent",
        meta=meta,
        findings=(finding,),
        risk_level="ATENÇÃO",
        score=15,
        exit_code=1,
    )

    for width in (100, 80):
        console, buffer = _console(width)
        render_report(report, console=console)
        text = buffer.getvalue()

        assert "tracker.example.org:8080" in text
        assert all(len(line) <= width for line in text.splitlines())


def test_render_cp1252_bar_falls_back_to_ascii() -> None:
    report = scan_meta(_long_path_meta())

    buffer = _Cp1252StringIO()
    console = Console(
        file=buffer,
        width=100,
        force_terminal=False,
        color_system=None,
    )
    render_report(report, console=console)
    text = buffer.getvalue()

    assert "Barra" in text
    assert "######----" in text
    assert "█" not in text
    text.encode("cp1252")


def test_render_safe_report_summary_and_no_dead_shortcuts() -> None:
    meta = TorrentMeta(
        name="filme.mkv",
        info_hash="a" * 40,
        total_size=1024,
        piece_length=16384,
    )
    report = scan_meta(meta)

    console, buffer = _console(100)
    render_report(report, console=console)
    text = buffer.getvalue()

    assert "Nenhum achado suspeito." in text
    assert "0 achado(s) · risco SEGURO · score 0/100 · exit 0" in text
    assert "SEGURO" in text
    assert "ACHADOS" in text
    assert "RESUMO" in text
    assert "0 / 100" in text
    assert "░░░░░░░░░░" in text
    _assert_closed_panel_boxes(
        text,
        (
            "INFORMAÇÕES",
            "AVALIAÇÃO DE SEGURANÇA",
            "ACHADOS",
            "RESUMO",
        ),
    )
    for shortcut in ("[O]", "[E]", "[S]", "[Q]"):
        assert shortcut not in text


def test_render_does_not_change_json_contract() -> None:
    report = scan_meta(_long_path_meta())
    before = report_to_json(report)
    payload = report_to_dict(report)

    console, _ = _console(100)
    render_report(report, console=console)

    assert report_to_json(report) == before
    assert set(payload) == {
        "tool",
        "version",
        "ok",
        "torrent_path",
        "exit_code",
        "risk_level",
        "score",
        "error",
        "torrent",
        "findings",
    }
    assert payload["version"] == __version__


def test_render_at_80_columns_truncates_path() -> None:
    meta = _long_path_meta()
    report = scan_meta(meta)

    console, buffer = _console(80)
    render_report(report, console=console)
    text = buffer.getvalue()

    assert "torrscan" in text
    assert "INFORMAÇÕES" in text
    assert "AVALIAÇÃO DE SEGURANÇA" in text
    assert "ACHADOS" in text
    assert "RESUMO" in text
    assert "pacote" in text
    assert "a" * 40 in text
    assert "aaaaaaaaaaaa...aaaaaaaaaaaa" not in text
    assert "ALTO_RISCO" in text
    assert "EXECUTABLE_FILE" in text
    assert "..." in text
    assert "setup.exe" in text
    assert meta.files[0].path not in text
    _assert_closed_panel_boxes(
        text,
        (
            "INFORMAÇÕES",
            "AVALIAÇÃO DE SEGURANÇA",
            "ACHADOS",
            "RESUMO",
        ),
    )
    assert all(len(line) <= 80 for line in text.splitlines())


def test_render_at_100_columns() -> None:
    meta = _long_path_meta()
    report = scan_meta(meta)

    console, buffer = _console(100)
    render_report(report, console=console)
    text = buffer.getvalue()

    assert "ALTO_RISCO" in text
    assert all(len(line) <= 100 for line in text.splitlines())


def test_render_error() -> None:
    report = ScanReport(
        torrent_path="arquivo.torrent",
        meta=None,
        error="falha de teste",
        exit_code=3,
    )

    console, buffer = _console(80)
    render_report(report, console=console)
    text = buffer.getvalue()

    assert "ERRO" in text
    assert "falha de teste" in text
    assert "exit 3" in text
    assert all(len(line) <= 80 for line in text.splitlines())


def test_report_json_is_stable() -> None:
    report = scan_meta(_long_path_meta())

    assert report_to_json(report) == report_to_json(report)
    payload = report_to_dict(report)
    assert payload["tool"] == "torrscan"
    assert payload["exit_code"] == 2
    assert payload["torrent"]["name"] == "pacote"
    assert payload["findings"][0]["rule_id"] == "EXECUTABLE_FILE"


def test_report_json_keeps_unicode_readable() -> None:
    meta = TorrentMeta(
        name="disco.iso",
        info_hash="a" * 40,
        total_size=1,
        piece_length=0,
    )
    report = scan_meta(meta)

    text = report_to_json(report)

    assert "ATENÇÃO" in text
    assert "\\u00c7" not in text
    assert json.loads(text)["risk_level"] == "ATENÇÃO"


def test_render_does_not_interpret_markup() -> None:
    meta = TorrentMeta(
        name="pacote",
        info_hash="a" * 40,
        total_size=1,
        piece_length=16384,
        files=(TorrentFileEntry(path="[red]evil.exe", length=1),),
    )
    report = scan_meta(meta)

    console, buffer = _console(80)
    render_report(report, console=console)
    text = buffer.getvalue()

    assert "[red]evil.exe" in text


def test_error_report_hides_torrent_and_findings_in_json() -> None:
    meta = _long_path_meta()
    finding = Finding(
        code="EXECUTABLE_FILE",
        message="extensão executável perigosa: .exe",
        risk_level="ALTO_RISCO",
        score=55,
        file_path="setup.exe",
    )
    report = ScanReport(
        torrent_path="arquivo.torrent",
        meta=meta,
        findings=(finding,),
        risk_level="ALTO_RISCO",
        score=55,
        exit_code=3,
        error="falha de teste",
    )

    payload = report_to_dict(report)
    assert payload["ok"] is False
    assert payload["risk_level"] is None
    assert payload["torrent"] is None
    assert payload["findings"] == []

    console, buffer = _console(80)
    render_report(report, console=console)
    text = buffer.getvalue()
    assert "ERRO" in text
    assert "falha de teste" in text
