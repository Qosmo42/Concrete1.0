"""Launchers, macOS scheduling and the files published with a release."""
from __future__ import annotations

import importlib.util
import plistlib
import subprocess
import sys
import zipfile
from pathlib import Path
from types import SimpleNamespace

import pytest

from vagaxcore.core import scheduler, updater
from vagaxcore.web import server as server_mod

REPO_ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def builder():
    spec = importlib.util.spec_from_file_location("build_release", REPO_ROOT / "scripts" / "build_release.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize(
    ("frequency", "expected"),
    [
        ("daily", [{"Hour": 8, "Minute": 30}]),
        ("weekdays", [{"Hour": 8, "Minute": 30, "Weekday": day} for day in range(1, 6)]),
        ("every_12h", [{"Hour": 8, "Minute": 30}, {"Hour": 20, "Minute": 30}]),
        ("every_6h", [{"Hour": hour, "Minute": 30} for hour in (2, 8, 14, 20)]),
        ("weekly", [{"Hour": 8, "Minute": 30, "Weekday": 0}]),
    ],
)
def test_launch_agent_for_every_frequency(tmp_path: Path, frequency: str, expected: list[dict]) -> None:
    agent = plistlib.loads(scheduler.render_launch_agent("/py thon", tmp_path, frequency=frequency, weekday="sun").encode())
    assert agent["StartCalendarInterval"] == expected
    assert agent["ProgramArguments"] == [
        "/py thon", "-m", "vagaxcore.cli", "run", "--no-open", "--scheduled", "--data-dir", str(tmp_path.resolve()),
    ]
    assert agent["RunAtLoad"] is False


def test_macos_schedule_install_status_and_remove(tmp_path: Path, monkeypatch) -> None:
    calls: list[list[str]] = []
    monkeypatch.setattr(scheduler.Path, "home", classmethod(lambda _cls: tmp_path))
    monkeypatch.setattr(scheduler.shutil, "which", lambda name: f"/bin/{name}")
    monkeypatch.setattr(scheduler, "_in_container", lambda: False)
    monkeypatch.setattr(
        scheduler.subprocess, "run",
        lambda cmd, **_k: calls.append(cmd) or SimpleNamespace(returncode=0, stdout="", stderr=""),
    )
    plist = tmp_path / "Library" / "LaunchAgents" / f"{scheduler.LAUNCH_AGENT}.plist"
    preview = scheduler.install_schedule(tmp_path, dry_run=True, platform_override="darwin")
    assert preview["platform"] == "macos"
    assert "StartCalendarInterval" in preview["plist"]
    assert not plist.exists()
    assert calls == []

    assert scheduler.install_schedule(tmp_path, platform_override="darwin")["installed"] is True
    assert plist.is_file()
    assert [call[1] for call in calls] == ["bootout", "bootstrap"]
    status = scheduler.schedule_status("darwin", data_dir=tmp_path)
    assert (status["platform"], status["available"], status["installed"]) == ("macos", True, True)
    assert scheduler.remove_schedule("darwin", data_dir=tmp_path) == {"platform": "macos", "removed": True}
    assert not plist.exists()


def test_windows_launcher_finishes_the_update_inside_one_block() -> None:
    raw = (REPO_ROOT / "iniciar-windows.bat").read_bytes().decode("utf-8")
    text = raw.replace("\r\n", "\n")
    # cmd reads the file while running it, and the update replaces it: nothing may be read in between.
    block = text[text.index(f'if "%EXIT_CODE%"=="{updater.RESTART_EXIT_CODE}" ('):]
    block = block[: block.index("\n)")]
    assert 'call "%VAGAXCORE_LAUNCHER%"' in block
    assert block.rstrip().endswith("goto run")
    assert "\n:run\n" in text
    assert "sync --inexact" in text


def test_mac_launcher_is_executable_and_uses_unix_line_endings() -> None:
    listing = subprocess.run(  # noqa: S603
        ["git", "ls-files", "--stage", "iniciar-mac.command", "iniciar-mac-linux.sh"],  # noqa: S607
        cwd=REPO_ROOT, check=True, capture_output=True, text=True,
    ).stdout.splitlines()
    assert [line.split()[0] for line in listing] == ["100755", "100755"]
    assert b"\r\n" not in (REPO_ROOT / "iniciar-mac.command").read_bytes()
    if sys.platform != "win32":
        subprocess.run(["bash", "-n", str(REPO_ROOT / "iniciar-mac.command")], check=True)  # noqa: S603,S607


def test_release_zip_has_what_people_need_and_nothing_private(builder, tmp_path: Path) -> None:
    builder.build_zip(REPO_ROOT, tmp_path / "vagaxcore.zip")
    with zipfile.ZipFile(tmp_path / "vagaxcore.zip") as archive:
        names = {name.removeprefix("vagaxcore/") for name in archive.namelist()}
        modes = {info.filename: info.external_attr >> 16 for info in archive.infolist()}
    assert {"iniciar-windows.bat", "iniciar-mac.command", "iniciar-mac-linux.sh", "uv.lock", "packs/tech-br.yml"} <= names
    assert not [name for name in names if name.startswith(("data/", ".env", "tests/", "site/", ".github/")) and name != ".env.example"]
    assert modes["vagaxcore/iniciar-mac.command"] & 0o111


def test_release_notes_come_from_the_changelog(builder) -> None:
    text = "# Changelog\n\n## [Unreleased]\n\n## [0.4.0] - 2026-12-21\n\n### Added\n\n- One\n\n## [0.3.2] - 2026-12-21\n\n- Old\n"
    assert builder.release_notes(text, "0.4.0") == "### Added\n\n- One\n"
    with pytest.raises(SystemExit):
        builder.release_notes(text, "9.9.9")


def test_reload_waits_until_the_code_is_valid_again(tmp_path: Path) -> None:
    (tmp_path / "ok.py").write_text("x = 1\n", encoding="utf-8")
    assert server_mod._code_is_valid(tmp_path) is True
    (tmp_path / "merging.py").write_text("<<<<<<< HEAD\nx = 1\n", encoding="utf-8")
    assert server_mod._code_is_valid(tmp_path) is False


def test_website_example_uses_the_real_score() -> None:
    from vagaxcore.scoring.fit_engine import requirements_part

    # The same numbers are in cloudflare/worker.test.mjs, for site/score.js.
    expected = {5: [1, 10, 18, 27, 35, 44], 6: [0, 8, 15, 22, 30, 38, 45]}
    for total, points in expected.items():
        terms = [f"term {index}" for index in range(total)]
        assert [
            requirements_part(terms[:known], terms[known:])[0] for known in range(total + 1)
        ] == points



def test_website_explains_the_real_fit_rules() -> None:
    import re

    from vagaxcore.core.location_tiers import DEFAULT_SCORES
    from vagaxcore.scoring import fit_engine

    page = (REPO_ROOT / "site" / "fit" / "index.html").read_text(encoding="utf-8")

    def numbers(table_id: str) -> list[tuple[int, ...]]:
        table = page.split(f'id="{table_id}"', 1)[1].split("</table>", 1)[0]
        rows = [re.findall(r"<td>(\d+)</td>", row) for row in table.split("<tr>")]
        return [tuple(map(int, row)) for row in rows if row]

    tiers = ("region", "remote", "state", "country", "unknown", "international")
    assert numbers("tabela-local") == [(DEFAULT_SCORES[tier],) for tier in tiers]
    levels = ("junior", "mid", "unspecified", "misleading_junior", "senior", "internship", "specialist")
    rules = [fit_engine.SENIORITY_PROFILES["junior"][level] for level in levels]
    assert numbers("tabela-nivel") == [(points, cap or 85 + points) for points, cap, _ in rules]

    terms = [f"term {index}" for index in range(6)]
    assert fit_engine.requirements_part([], [])[0] == fit_engine.requirements_part(terms[:3], terms[3:])[0] == 22
    assert (fit_engine.AREA_MAX, fit_engine.AREA_BODY_ONLY, fit_engine.FEW_TERMS) == (20, 5, 6)
    job = {"title": "Analista de Dados Júnior", "location": "Recife, PE", "description": " ".join(terms)}
    config = {
        "target_roles": ["analista de dados"],
        "profile": {"target_levels": ["junior"]},
        "search": {"location_priority": {"region_cities": ["Curitiba"], "state_code": "pr"}},
    }
    parts = {"highlights": terms[:4], "canon": {}, "gaps": terms[4:], "evidence_terms": terms[:4]}
    assert fit_engine.fit(job, config, **parts)["score"] == 73
    assert fit_engine.fit({**job, "modality": "Remoto"}, config, **parts)["score"] == 85


def test_website_terms_have_their_published_count() -> None:
    import json

    source = (REPO_ROOT / "site" / "areas.js").read_text(encoding="utf-8")
    areas = json.loads(source.split("AREAS = ", 1)[1].rstrip().removesuffix(";"))
    rows = {
        line.split(" | ")[0].removeprefix("| "): line
        for line in (REPO_ROOT / "docs" / "TERMOS_DO_SITE.md").read_text(encoding="utf-8").splitlines()
        if line.startswith("| ") and not line.startswith(("| Especialidade", "| ---"))
    }
    # Run scripts/site_terms.py after changing site/areas.js.
    for specialties in areas.values():
        for specialty, terms in specialties.items():
            assert specialty in rows, specialty
            assert all(f" {term} " in rows[specialty] for term in terms), specialty


def test_website_example_lists_every_area_and_specialty_of_the_packs() -> None:
    import json

    from vagaxcore.core.config import load_pack

    source = (REPO_ROOT / "site" / "areas.js").read_text(encoding="utf-8")
    site = json.loads(source.split("AREAS = ", 1)[1].rstrip().removesuffix(";"))
    packs = {
        area["label"]: [specialty["label"] for specialty in area["specialties"]]
        for path in sorted((REPO_ROOT / "packs").glob("*.yml"))
        for area in load_pack(path.stem).get("areas", [])
    }
    assert set(site) == set(packs)
    for area, labels in packs.items():
        # The website may shorten a label ("Marca e identidade visual" is "Marca"), in the same order.
        assert len(site[area]) == len(labels), area
        assert all(label.startswith(name) for name, label in zip(site[area], labels, strict=True)), area


def test_website_example_uses_only_terms_the_packs_know() -> None:
    import json

    from vagaxcore.core.config import load_pack

    known = {
        term
        for pack in ("tech-br", "design-br")
        for terms in load_pack(pack)["keywords"].values()
        for term in terms
    }
    source = (REPO_ROOT / "site" / "areas.js").read_text(encoding="utf-8")
    areas = json.loads(source.split("AREAS = ", 1)[1].rstrip().removesuffix(";"))
    lists = [terms for specialties in areas.values() for terms in specialties.values()]
    assert all(1 < len(specialties) <= 6 for specialties in areas.values())  # Two rows of three.
    assert all(len(set(terms)) == 6 for terms in lists)  # Fewer would not start at 55.
    assert {term.lower() for terms in lists for term in terms} <= known
