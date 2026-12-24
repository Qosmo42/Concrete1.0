"""Testes das regras estáticas do torrscan."""

from __future__ import annotations

import pytest

from torrscan.models import TorrentFileEntry, TorrentMeta
from torrscan.rules import scan_meta


def _single(name: str) -> TorrentMeta:
    return TorrentMeta(
        name=name,
        info_hash="0" * 40,
        total_size=1,
        piece_length=0,
    )


def _files(*paths: str) -> TorrentMeta:
    entries = tuple(TorrentFileEntry(path=path, length=1) for path in paths)
    return TorrentMeta(
        name="torrent",
        info_hash="0" * 40,
        total_size=len(entries),
        piece_length=0,
        files=entries,
    )


def test_benign_media_is_safe() -> None:
    report = scan_meta(_single("filme.mkv"))

    assert report.findings == ()
    assert report.score == 0
    assert report.risk_level == "SEGURO"
    assert report.exit_code == 0


def test_benign_multi_file_is_safe() -> None:
    report = scan_meta(_files("filmes/um.mp4", "livro.pdf", "musica.flac"))

    assert report.findings == ()
    assert report.score == 0
    assert report.risk_level == "SEGURO"


def test_rtlo_detected() -> None:
    report = scan_meta(_single("fatura\u202eexe.txt"))

    assert [finding.code for finding in report.findings] == ["RTLO"]
    assert report.score == 60
    assert report.risk_level == "ALTO_RISCO"
    assert report.exit_code == 2


def test_other_bidi_control_detected() -> None:
    report = scan_meta(_single("documento\u202d.txt"))

    assert [finding.code for finding in report.findings] == ["BIDI_CONTROL"]
    assert report.score == 50
    assert report.risk_level == "ALTO_RISCO"
    assert report.exit_code == 2


def test_double_extension_detected() -> None:
    report = scan_meta(_single("filme.mp4.exe"))

    assert {finding.code for finding in report.findings} == {
        "EXECUTABLE_FILE",
        "DOUBLE_EXTENSION",
    }
    assert report.score == 90
    assert report.risk_level == "ALTO_RISCO"
    assert report.exit_code == 2


def test_media_with_executable_elevates_severity() -> None:
    report = scan_meta(_files("filme.mkv", "setup.exe"))

    codes = [finding.code for finding in report.findings]
    assert "MEDIA_WITH_EXECUTABLE" in codes
    assert "EXECUTABLE_FILE" in codes
    assert report.score == 85
    assert report.risk_level == "ALTO_RISCO"
    assert report.exit_code == 2

    context = next(f for f in report.findings if f.code == "MEDIA_WITH_EXECUTABLE")
    assert context.path == "setup.exe"
    assert context.rule_id == "MEDIA_WITH_EXECUTABLE"
    assert "filme.mkv" in context.reason


def test_media_with_script_elevates_severity() -> None:
    report = scan_meta(_files("filme.mp4", "run.bat"))

    codes = {finding.code for finding in report.findings}
    assert codes == {"SCRIPT_FILE", "MEDIA_WITH_EXECUTABLE"}
    assert report.score == 85
    assert report.risk_level == "ALTO_RISCO"


def test_disk_image_alone_is_attention() -> None:
    report = scan_meta(_single("disco.iso"))

    assert [finding.code for finding in report.findings] == ["DISK_IMAGE"]
    assert report.score == 15
    assert report.risk_level == "ATENÇÃO"
    assert report.exit_code == 1


def test_disk_image_in_multi_file_keeps_base_score() -> None:
    report = scan_meta(_files("disco.iso", "leia-me.txt"))

    assert [finding.code for finding in report.findings] == ["DISK_IMAGE"]
    assert report.score == 30
    assert report.risk_level == "ATENÇÃO"
    assert report.exit_code == 1


def test_disk_image_with_embedded_executable_keeps_base_score() -> None:
    report = scan_meta(_files("disco.iso", "setup.exe"))

    disk = next(finding for finding in report.findings if finding.code == "DISK_IMAGE")
    assert disk.score == 30
    assert report.risk_level == "ALTO_RISCO"


def test_trailing_dot_still_detects_dangerous_extension() -> None:
    report = scan_meta(_single("setup.exe."))

    assert {finding.code for finding in report.findings} == {
        "EXECUTABLE_FILE",
        "TRAILING_DOT_SPACE",
    }
    assert report.score == 85
    assert report.risk_level == "ALTO_RISCO"


def test_trailing_space_is_attention() -> None:
    report = scan_meta(_single("nota.txt "))

    assert [finding.code for finding in report.findings] == ["TRAILING_DOT_SPACE"]
    assert report.score == 30
    assert report.risk_level == "ATENÇÃO"
    assert report.exit_code == 1


@pytest.mark.parametrize(
    "extension",
    [".exe", ".msi", ".bat", ".cmd", ".ps1", ".vbs", ".scr", ".lnk", ".jar", ".iso", ".img"],
)
def test_dangerous_extensions_are_detected(extension: str) -> None:
    report = scan_meta(_single(f"arquivo{extension}"))

    assert report.findings
    assert report.risk_level in {"ATENÇÃO", "ALTO_RISCO"}
    assert report.exit_code in {1, 2}


def test_windows_separator_path_is_handled() -> None:
    report = scan_meta(_files("pasta\\setup.exe"))

    assert [finding.code for finding in report.findings] == ["EXECUTABLE_FILE"]
    assert report.risk_level == "ALTO_RISCO"


def test_score_is_capped_at_100() -> None:
    report = scan_meta(_files("a.exe", "b.exe", "c.exe"))

    assert report.score == 100
    assert report.risk_level == "ALTO_RISCO"
    assert report.exit_code == 2


def test_scan_is_deterministic() -> None:
    meta = _files("filme.mkv", "setup.exe", "script.bat")

    assert scan_meta(meta) == scan_meta(meta)
