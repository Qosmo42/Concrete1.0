import pytest

from web import render


def test_empty_snapshot():
    with pytest.raises(ValueError, match="Empty snapshot"):
        render.render("Offline", {"picks": {}})


def test_render_uses_project_assets_outside_working_directory(tmp_path, monkeypatch):
    assets = tmp_path / "assets"
    assets.mkdir()
    (assets / "bundle.js").write_text("startApp()")
    (assets / "style.css").write_text("body{margin:0}")
    monkeypatch.setattr(render, "WEB", assets)
    monkeypatch.chdir(tmp_path)
    html = render.render(
        "Offline", {"picks": {"1": {"Popularity": [{"name": "</script>"}]}}}
    )
    assert "startApp()" in html and "body{margin:0}" in html
    assert r"\u003c/script>" in html
