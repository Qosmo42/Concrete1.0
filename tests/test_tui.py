"""Testes da TUI (seleção, resultado e navegação)."""

from __future__ import annotations

import asyncio
import os
from pathlib import Path

import bencodepy
import pytest

pytest.importorskip("textual")

from textual.widgets import Input, ListView, Static  # noqa: E402

from torrscan import DEFAULT_MAX_SIZE  # noqa: E402
from torrscan.parser import parse_torrent_bytes  # noqa: E402
from torrscan.tui.app import (  # noqa: E402
    ResultScreen,
    SelectorScreen,
    TorrscanApp,
    _build_findings_renderable,
    _build_security_renderable,
    _infer_category,
    _resolve_start_dir,
    _risk_badge,
    discover_torrents,
    run_tui,
    scan_torrent,
)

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


def _risky_torrent() -> bytes:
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


def _panel_title(screen, selector: str) -> str:
    content = screen.query_one(selector, Static).content
    return content.title.plain


def test_default_start_dir_resolves_to_existing_directory() -> None:
    start_dir = _resolve_start_dir(None)

    assert start_dir.is_dir()


def test_app_without_start_dir_opens_selector(
    tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.chdir(tmp_path)
    app = TorrscanApp()

    async def scenario() -> None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            assert isinstance(app.screen, SelectorScreen)

    asyncio.run(scenario())


def test_run_tui_defaults_to_strict_offline_and_default_max_bytes(
    monkeypatch,
) -> None:
    captured: dict[str, object] = {}

    class FakeApp:
        def __init__(self, start_dir=None, *, mode, max_bytes):
            captured.update(
                {"start_dir": start_dir, "mode": mode, "max_bytes": max_bytes}
            )

        def run(self) -> int:
            return 2

    monkeypatch.setattr("torrscan.tui.app.TorrscanApp", FakeApp)

    assert run_tui() == 2
    assert captured == {
        "start_dir": None,
        "mode": "strict-offline",
        "max_bytes": DEFAULT_MAX_SIZE,
    }


def test_selecting_torrent_opens_result_screen_with_blocks(tmp_path: Path) -> None:
    _write(tmp_path, "risky.torrent", _risky_torrent())
    app = TorrscanApp(tmp_path)

    async def scenario() -> None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            assert isinstance(app.screen, SelectorScreen)
            await pilot.press("enter")
            await pilot.pause()

            assert isinstance(app.screen, ResultScreen)
            assert _panel_title(app.screen, "#result-info") == "INFORMAÇÕES"
            assert (
                _panel_title(app.screen, "#result-security")
                == "AVALIAÇÃO DE SEGURANÇA"
            )
            assert _panel_title(app.screen, "#result-findings") == "ACHADOS"
            assert _panel_title(app.screen, "#result-summary") == "RESUMO"
            findings_panel = app.screen.query_one(
                "#result-findings", Static
            ).content
            table_cells = [
                str(cell)
                for column in findings_panel.renderable.columns
                for cell in column.cells
            ]
            assert any("EXECUTABLE_FILE" in cell for cell in table_cells)

    asyncio.run(scenario())


def test_result_screen_back_navigation_with_b_and_escape(tmp_path: Path) -> None:
    _write(tmp_path, "safe.torrent", _safe_torrent())
    app = TorrscanApp(tmp_path)

    async def scenario() -> None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            await pilot.press("enter")
            await pilot.pause()
            assert isinstance(app.screen, ResultScreen)

            await pilot.press("b")
            await pilot.pause()
            assert isinstance(app.screen, SelectorScreen)

            await pilot.press("enter")
            await pilot.pause()
            assert isinstance(app.screen, ResultScreen)

            await pilot.press("escape")
            await pilot.pause()
            assert isinstance(app.screen, SelectorScreen)

    asyncio.run(scenario())


def test_result_screen_rescan_updates_exit_code(tmp_path: Path) -> None:
    path = _write(tmp_path, "scan.torrent", _safe_torrent())
    app = TorrscanApp(tmp_path)

    async def scenario() -> int | None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            await pilot.press("enter")
            await pilot.pause()
            assert isinstance(app.screen, ResultScreen)
            assert app.screen.report.exit_code == 0

            path.write_bytes(_risky_torrent())
            await pilot.press("r")
            await pilot.pause()
            assert isinstance(app.screen, ResultScreen)
            assert app.screen.report.exit_code == 2

            await pilot.press("q")
            await pilot.pause()
        return app.return_value

    assert asyncio.run(scenario()) == 2


def test_result_screen_quit_preserves_exit_code_for_error(
    tmp_path: Path,
) -> None:
    _write(tmp_path, "broken.torrent", b"not bencode")
    app = TorrscanApp(tmp_path)

    async def scenario() -> int | None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            await pilot.press("enter")
            await pilot.pause()
            assert isinstance(app.screen, ResultScreen)
            assert app.screen.report.exit_code == 3
            assert _panel_title(app.screen, "#result-info") == "ERRO"
            verdict = app.screen.query_one(
                "#result-verdict", Static
            ).content.renderable.plain
            assert "Conteúdo" in verdict
            assert "Veredito" in verdict
            assert "[ERRO]" in verdict

            await pilot.press("q")
            await pilot.pause()
        return app.return_value

    assert asyncio.run(scenario()) == 3


def test_result_palette_uses_green_panels_and_red_attention(
    tmp_path: Path,
) -> None:
    path = _write(tmp_path, "iso.torrent", _attention_torrent())
    report = scan_torrent(path)
    assert report.risk_level == "ATENÇÃO"

    security = _build_security_renderable(report)
    assert security.border_style == "#168A32"
    assert security.title.style == "bold #39FF14"

    security_content = security.renderable
    assert "██░░░░░░░░" in security_content.plain
    assert "##--------" not in security_content.plain
    assert any("#FF3030" in str(span.style) for span in security_content.spans)
    assert not any("#FFB000" in str(span.style) for span in security_content.spans)

    badge = _risk_badge("ATENÇÃO")
    assert "#FF3030" in badge.style
    assert " on " not in badge.style

    findings = _build_findings_renderable(report)
    assert findings.border_style == "#168A32"
    assert findings.title.style == "bold #39FF14"


def _isolate_discovery(tmp_path: Path, monkeypatch) -> tuple[Path, Path]:
    home = tmp_path / "home"
    downloads = home / "Downloads"
    cwd = tmp_path / "cwd"
    downloads.mkdir(parents=True)
    cwd.mkdir()
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: home))
    monkeypatch.chdir(cwd)
    return cwd, downloads


def _static_text(widget: Static) -> str:
    content = widget.content
    return content.plain if hasattr(content, "plain") else str(content)


def test_discovers_current_and_downloads_newest_first_and_shallow(
    tmp_path: Path, monkeypatch
) -> None:
    cwd, downloads = _isolate_discovery(tmp_path, monkeypatch)
    older = _write(cwd, "antigo.torrent", _safe_torrent())
    middle = _write(downloads, "meio.torrent", _safe_torrent())
    newer = _write(downloads, "novo.torrent", _safe_torrent())
    nested = cwd / "sub"
    nested.mkdir()
    _write(nested, "ignorado.torrent", _safe_torrent())
    os.utime(older, (1_000, 1_000))
    os.utime(middle, (2_000, 2_000))
    os.utime(newer, (3_000, 3_000))

    entries = discover_torrents([cwd, downloads])

    assert [path for path, _, _ in entries] == [newer, middle, older]


def test_selector_discovers_current_and_downloads(
    tmp_path: Path, monkeypatch
) -> None:
    cwd, downloads = _isolate_discovery(tmp_path, monkeypatch)
    older = _write(cwd, "cwd.torrent", _safe_torrent())
    newer = _write(downloads, "downloads.torrent", _safe_torrent())
    os.utime(older, (1_000, 1_000))
    os.utime(newer, (2_000, 2_000))
    app = TorrscanApp()

    async def scenario() -> None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            assert isinstance(app.screen, SelectorScreen)
            list_view = app.screen.query_one("#file-list", ListView)
            assert [child.path for child in list_view.children] == [newer, older]
            assert "2 .torrent" in _static_text(
                app.screen.query_one("#count", Static)
            )
            empty = app.screen.query_one("#empty-state", Static)
            assert "hidden" in empty.classes

    asyncio.run(scenario())


def test_selector_empty_state_and_quick_path_input(
    tmp_path: Path, monkeypatch
) -> None:
    _isolate_discovery(tmp_path, monkeypatch)
    outside = tmp_path / "outside"
    outside.mkdir()
    valid = _write(outside, "safe.torrent", _safe_torrent())
    app = TorrscanApp()

    async def scenario() -> None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            assert isinstance(app.screen, SelectorScreen)
            empty = app.screen.query_one("#empty-state", Static)
            assert "hidden" not in empty.classes
            assert "Nenhum .torrent encontrado" in _static_text(empty)
            path_input = app.screen.query_one("#path-input", Input)
            assert path_input.has_focus

            path_input.value = str(valid)
            await pilot.pause()
            await pilot.press("enter")
            await pilot.pause()

            assert isinstance(app.screen, ResultScreen)
            assert app.screen.report.risk_level == "SEGURO"

    asyncio.run(scenario())


def test_selector_quick_path_missing_shows_feedback(
    tmp_path: Path, monkeypatch
) -> None:
    _isolate_discovery(tmp_path, monkeypatch)
    app = TorrscanApp()

    async def scenario() -> None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            path_input = app.screen.query_one("#path-input", Input)
            path_input.value = str(tmp_path / "nao_existe.torrent")
            await pilot.pause()
            await pilot.press("enter")
            await pilot.pause()

            assert isinstance(app.screen, SelectorScreen)
            feedback = app.screen.query_one("#path-feedback", Static)
            assert "hidden" not in feedback.classes
            assert "não encontrado" in _static_text(feedback)

    asyncio.run(scenario())


def test_selector_quick_path_directory_changes_directory(
    tmp_path: Path, monkeypatch
) -> None:
    cwd, _ = _isolate_discovery(tmp_path, monkeypatch)
    other = tmp_path / "outra"
    other.mkdir()
    torrent = _write(other, "outro.torrent", _safe_torrent())
    app = TorrscanApp()

    async def scenario() -> None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            path_input = app.screen.query_one("#path-input", Input)
            path_input.value = str(other)
            await pilot.pause()
            await pilot.press("enter")
            await pilot.pause()

            list_view = app.screen.query_one("#file-list", ListView)
            assert [child.path for child in list_view.children] == [torrent]
            assert cwd != other

    asyncio.run(scenario())


def test_result_verdict_block_for_safe_torrent(
    tmp_path: Path, monkeypatch
) -> None:
    cwd, _ = _isolate_discovery(tmp_path, monkeypatch)
    tracker = "udp://tracker.example:80/announce"
    info = {
        b"name": b"filme.mkv",
        b"length": 1024,
        b"piece length": 16384,
        b"pieces": PIECES,
    }
    _write(cwd, "filme.torrent", _build(info, {b"announce": tracker.encode()}))
    app = TorrscanApp()

    async def scenario() -> None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            await pilot.press("enter")
            await pilot.pause()

            assert isinstance(app.screen, ResultScreen)
            scroll = app.screen.query_one("#result-scroll")
            assert scroll.children[0].id == "result-verdict"
            panel = app.screen.query_one("#result-verdict", Static).content
            assert panel.title.plain == "RESUMO + VEREDITO"
            text = panel.renderable.plain
            assert "Conteúdo" in text
            assert "Veredito" in text
            assert "Do que se trata" not in text
            assert "É seguro?" not in text
            assert "filme.mkv" in text
            assert "1.0 KiB" in text
            assert "1 arquivo(s)" in text
            assert "filme/série" in text
            assert "Trackers principais" in text
            assert tracker in text
            assert "[SEGURO]" in text
            assert "Nenhum indicador suspeito" in text

            lines = text.splitlines()
            value_column = next(
                line.index("filme.mkv")
                for line in lines
                if "filme.mkv" in line
            )
            nivel_line = next(line for line in lines if "Nível" in line)
            motivo_line = next(line for line in lines if "Motivo" in line)
            assert nivel_line.index("[SEGURO]") == value_column
            assert motivo_line.index("Nenhum indicador") == value_column

    asyncio.run(scenario())


def test_result_verdict_block_highlights_executable_risk(
    tmp_path: Path, monkeypatch
) -> None:
    cwd, _ = _isolate_discovery(tmp_path, monkeypatch)
    _write(cwd, "risco.torrent", _risky_torrent())
    app = TorrscanApp()

    async def scenario() -> None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            await pilot.press("enter")
            await pilot.pause()

            assert isinstance(app.screen, ResultScreen)
            panel = app.screen.query_one("#result-verdict", Static).content
            text = panel.renderable.plain
            assert "Conteúdo" in text
            assert "Veredito" in text
            assert "[PERIGO]" in text
            assert "Executável/script suspeito" in text
            assert "setup.exe" in text
            assert "EXECUTABLE_FILE" in text
            assert "software" in text

    asyncio.run(scenario())


def test_result_verdict_block_attention_for_disk_image(
    tmp_path: Path, monkeypatch
) -> None:
    cwd, _ = _isolate_discovery(tmp_path, monkeypatch)
    _write(cwd, "disco.torrent", _attention_torrent())
    app = TorrscanApp()

    async def scenario() -> None:
        async with app.run_test(size=(120, 40)) as pilot:
            await pilot.pause()
            await pilot.press("enter")
            await pilot.pause()

            assert isinstance(app.screen, ResultScreen)
            panel = app.screen.query_one("#result-verdict", Static).content
            text = panel.renderable.plain
            assert "Conteúdo" in text
            assert "Veredito" in text
            assert "[ATENÇÃO]" in text
            assert "DISK_IMAGE" in text
            assert "imagem / sistema" in text
            assert "outro" not in text

    asyncio.run(scenario())


def test_security_assessment_aligns_risk_badge_with_values(
    tmp_path: Path,
) -> None:
    path = _write(tmp_path, "iso.torrent", _attention_torrent())
    report = scan_torrent(path)
    assert report.risk_level == "ATENÇÃO"
    security = _build_security_renderable(report)
    lines = security.renderable.plain.splitlines()
    score_line = next(line for line in lines if line.startswith("Score"))
    nivel_line = next(line for line in lines if line.startswith("Nível"))
    exit_line = next(line for line in lines if line.startswith("Exit"))

    score_column = score_line.index(f"{report.score} / 100")
    nivel_column = nivel_line.index("ATENÇÃO")
    exit_column = exit_line.index(str(report.exit_code))

    assert score_column == nivel_column == exit_column

    badge = _risk_badge("ATENÇÃO")
    assert badge.plain == "ATENÇÃO"


@pytest.mark.parametrize(
    ("name", "files", "expected"),
    [
        ("filme.mkv", None, "filme/série"),
        ("musica.flac", None, "áudio"),
        ("setup.exe", None, "software"),
        ("Game.Repack/setup.exe", ["Game.Repack/setup.exe"], "jogo"),
        ("kali-linux-2026.3-live-amd64.iso", None, "imagem / sistema"),
        ("sistema.img", None, "imagem / sistema"),
        ("leia.txt", None, "outro"),
    ],
)
def test_infer_category(name: str, files: list[str] | None, expected: str) -> None:
    info: dict[bytes, object] = {
        b"name": name.encode(),
        b"piece length": 16384,
        b"pieces": PIECES,
    }
    if files:
        info[b"files"] = [
            {
                b"length": 1,
                b"path": [part.encode() for part in path.split("/")],
            }
            for path in files
        ]
    else:
        info[b"length"] = 10
    meta = parse_torrent_bytes(bencodepy.encode({b"info": info}))

    assert _infer_category(meta) == expected
