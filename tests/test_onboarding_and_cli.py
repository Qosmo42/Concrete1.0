from __future__ import annotations

from pathlib import Path

import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject, NumberObject

from vagaxcore import cli
from vagaxcore.core import scheduler
from vagaxcore.core.config import load_pack
from vagaxcore.onboarding import wizard
from vagaxcore.onboarding.cv_parser import extract_cv_text, match_cv_against_pack

REPO_ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize("case", ["scanned", "empty", "unmatched", "encrypted", "corrupt", "image"])
def test_invalid_cv_import_preserves_existing_profile_and_cache(tmp_path: Path, case: str, capsys) -> None:
    data_dir = tmp_path / "data"
    cache_dir = data_dir / "cache"
    cache_dir.mkdir(parents=True)
    preserved = {
        data_dir / "config.yml": "existing configuration",
        data_dir / "candidate_profile.yml": "existing truthful profile",
        cache_dir / "gupy.json": "existing cached jobs",
    }
    for path, content in preserved.items():
        path.write_text(content, encoding="utf-8")

    suffix = {"empty": ".txt", "unmatched": ".txt", "image": ".png"}.get(case, ".pdf")
    cv_file = tmp_path / (case + suffix)
    if case == "empty":
        cv_file.write_text(" \n\t", encoding="utf-8")
    elif case == "unmatched":
        cv_file.write_text("Experiência em jardinagem e artesanato.", encoding="utf-8")
    elif case in ("scanned", "encrypted"):
        writer = PdfWriter()
        page = writer.add_blank_page(width=100, height=100)
        image = DecodedStreamObject()
        image.set_data(b"\xff\xff\xff")
        image.update({
            NameObject("/Type"): NameObject("/XObject"),
            NameObject("/Subtype"): NameObject("/Image"),
            NameObject("/Width"): NumberObject(1),
            NameObject("/Height"): NumberObject(1),
            NameObject("/ColorSpace"): NameObject("/DeviceRGB"),
            NameObject("/BitsPerComponent"): NumberObject(8),
        })
        page[NameObject("/Resources")] = DictionaryObject({
            NameObject("/XObject"): DictionaryObject({NameObject("/Im0"): writer._add_object(image)}),
        })
        content = DecodedStreamObject()
        content.set_data(b"q 100 0 0 100 0 0 cm /Im0 Do Q")
        page[NameObject("/Contents")] = writer._add_object(content)
        if case == "encrypted":
            writer.encrypt("test-password")
        with cv_file.open("wb") as stream:
            writer.write(stream)
    else:
        cv_file.write_bytes(b"invalid file fixture")

    assert cli.main(["init", "--non-interactive", "--cv", str(cv_file), "--data-dir", str(data_dir)]) == 1
    error = capsys.readouterr().err
    assert "Erro:" in error
    if case == "scanned":
        assert "OCR" in error
    if case == "unmatched":
        assert "competências" in error
    for path, content in preserved.items():
        assert path.read_text(encoding="utf-8") == content


def test_cv_parser_matches_tech_br_pack() -> None:
    pack = load_pack("tech-br", packs_dir=REPO_ROOT / "packs")
    cv_text = """
    Estudante de Ciência da Computação (graduando, 5º semestre).
    Projetos com Python, SQL, PostgreSQL, Docker, Git e React.
    Interesse em estágio em desenvolvimento backend ou dados.
    """
    match = match_cv_against_pack(cv_text, pack)
    assert "python" in match["skills"]
    assert "sql" in match["skills"]
    assert "docker" in match["skills"]
    assert match["detected_level"] == "internship"
    assert match["detected_tracks"]


def test_cli_init_doctor_and_schedule_dry_run(tmp_path: Path) -> None:
    cv_file = tmp_path / "cv.txt"
    cv_file.write_text("Graduando em BSI. Python, SQL, Git, FastAPI, Docker.", encoding="utf-8")
    data_dir = tmp_path / "data"

    rc = cli.main([
        "init",
        "--non-interactive",
        "--pack", "tech-br",
        "--cv", str(cv_file),
        "--level", "estagio",
        "--city", "Belo Horizonte",
        "--state", "MG",
        "--data-dir", str(data_dir),
    ])
    assert rc == 0
    assert (data_dir / "config.yml").exists()
    assert (data_dir / "candidate_profile.yml").exists()

    assert cli.main(["doctor", "--data-dir", str(data_dir)]) == 0

    linux = scheduler.install_schedule(data_dir, run_time="08:30", dry_run=True, platform_override="linux")
    assert "Persistent=true" in linux["timer"]
    assert "vagaxcore.cli run --no-open" in linux["service"]

    win = scheduler.install_schedule(data_dir, run_time="08:30", dry_run=True, platform_override="win32")
    assert "<StartWhenAvailable>true</StartWhenAvailable>" in win["xml"]
    assert "vagaxcore.cli run --no-open" in win["xml"]


def test_sample_cvs_parse_with_expected_levels_and_skills() -> None:
    pack = load_pack("tech-br", packs_dir=REPO_ROOT / "packs")

    junior_text = extract_cv_text(REPO_ROOT / "examples" / "tech-junior" / "sample_cv.md")
    junior = match_cv_against_pack(junior_text, pack)
    assert junior["detected_level"] == "junior"
    for skill in ("python", "sql", "docker", "git"):
        assert skill in junior["skills"]
    assert junior["detected_tracks"]

    intern_text = extract_cv_text(REPO_ROOT / "examples" / "tech-estagio" / "sample_cv.md")
    intern = match_cv_against_pack(intern_text, pack)
    assert intern["detected_level"] == "internship"
    for skill in ("python", "sql", "pandas", "git"):
        assert skill in intern["skills"]
    assert intern["detected_tracks"]


def test_internship_wizard_adds_security_and_cloud_roles() -> None:
    pack = load_pack("tech-br", packs_dir=REPO_ROOT / "packs")
    config, _ = wizard.build_initial_files(
        pack_name="tech-br",
        pack=pack,
        display_name="Perfil Teste",
        level="estagio",
        city="Curitiba",
        state_code="PR",
        tracks=["security", "cloud_devops"],
    )
    roles = config["target_roles"]
    assert "estágio segurança da informação" in roles
    assert "cybersecurity intern" in roles
    assert "estágio devops" in roles


def test_optional_prompt_and_track_aliases(monkeypatch) -> None:
    prompts: list[str] = []

    def fake_input(prompt: str) -> str:
        prompts.append(prompt)
        return ""

    monkeypatch.setattr("builtins.input", fake_input)
    result = wizard._prompt("Exclusões extras de título", optional=True)
    assert result == ""
    assert "[Enter para pular]" in prompts[0]

    assert wizard._normalize_tracks(["segurança", "appsec", "dados"]) == ["security", "data_ai"]


def test_run_init_clears_stale_source_cache_but_preserves_user_files(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    cache_dir = data_dir / "cache"
    cache_dir.mkdir(parents=True)
    (cache_dir / "solides.json").write_text('{"jobs": []}', encoding="utf-8")
    (cache_dir / "employer_modality.json").write_text("{}", encoding="utf-8")
    (data_dir / "applications.json").write_text('{"j1": {"status": "saved"}}', encoding="utf-8")

    wizard.run_init(
        data_dir,
        pack_name="tech-br",
        display_name="Perfil Teste",
        level="junior",
        city="São Paulo",
        state_code="SP",
        non_interactive=True,
        packs_dir=REPO_ROOT / "packs",
    )
    assert not (cache_dir / "solides.json").exists()
    assert (cache_dir / "employer_modality.json").exists()
    assert (data_dir / "applications.json").exists()
