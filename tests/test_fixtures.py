import json

from app import fixtures as fx
from app.engine import StationParams


def test_fixture_loader_resolves_relative_to_repo_root_not_cwd(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    platform = fx.load_platform_fixture()
    assert len(platform["stations"]) == 15
    assert len(platform["alternates"]) == 6
    fog = fx.load_fog_prior()
    assert fog["bands"] == ["00-03", "03-06", "06-09", "09-12", "12-24"]
    delay = fx.load_delay_prior()
    assert delay["v"] == 1
    assert len(fx.load_scenarios()) >= 4


def test_fixture_loader_env_override(tmp_path, monkeypatch):
    scenarios = tmp_path / "scenarios"
    scenarios.mkdir()
    (tmp_path / "platform-change.json").write_text(
        json.dumps({"stations": [], "alternates": []}), encoding="utf-8"
    )
    (scenarios / "custom.json").write_text(json.dumps({"id": "custom"}), encoding="utf-8")
    monkeypatch.setenv(fx.ENV_FIXTURES_DIR, str(tmp_path))

    assert fx.fixtures_dir() == tmp_path.resolve()
    assert fx.load_platform_fixture()["stations"] == []
    assert fx.load_scenario("custom")["id"] == "custom"
    assert [s["id"] for s in fx.load_scenarios()] == ["custom"]


def test_station_lookup_and_typed_params():
    record = fx.station_by_code("ndls")
    assert record is not None and record["chg"] == 12
    params = fx.station_params("NDLS")
    assert isinstance(params, StationParams)
    assert params.platforms == 16
    assert fs_station_codes()[:3] == ["NDLS", "GZB", "ALJN"]
    assert fx.station_params("XXXX") is None


def fs_station_codes() -> list[str]:
    return [station.code for station in fx.platform_fixture_stations()]
