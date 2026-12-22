import json

import pytest
from conftest import load_scenario_files
from conftest import run_scenario as golden_run_scenario

from app.adapters import replay
from app.adapters.errors import UnknownScenario
from app.fixtures import load_scenario

EXPECTED_IDS = [
    "fog-morning-ndls",
    "tight-change-howrah",
    "last-train-home",
    "stale-feed",
    "both-legs-late",
]

CANONICAL_DECISION_KEYS = {
    "v",
    "state",
    "pMake",
    "pLow",
    "slackSec",
    "sigmaSec",
    "parts",
    "reasons",
    "nextService",
    "alternatives",
    "nextCheckAt",
    "explain",
    "provenance",
}


def test_list_scenarios_returns_the_five_presets_in_order():
    scenarios = replay.list_scenarios()
    assert [scenario.id for scenario in scenarios] == EXPECTED_IDS
    presets = replay.preset_summaries()
    assert [preset["id"] for preset in presets] == EXPECTED_IDS
    for preset in presets:
        assert preset["title"]
        assert preset["blurb"]


def test_aliases_resolve_to_canonical_ids():
    assert replay.resolve_scenario_id("fog-ndls") == "fog-morning-ndls"
    assert replay.resolve_scenario_id("howrah") == "tight-change-howrah"
    assert replay.resolve_scenario_id(" FOG-NDLS ") == "fog-morning-ndls"
    assert replay.resolve_scenario_id("last-train-home") == "last-train-home"
    assert replay.resolve_scenario_id("nope") is None
    assert replay.resolve_scenario_id("") is None
    assert replay.resolve_scenario_id(None) is None  # type: ignore[arg-type]


def test_get_scenario_accepts_alias_and_rejects_unknown():
    assert replay.get_scenario("fog-ndls").id == "fog-morning-ndls"
    assert replay.get_scenario("howrah").id == "tight-change-howrah"
    with pytest.raises(UnknownScenario):
        replay.get_scenario("definitely-not-a-scenario")


@pytest.mark.parametrize("scenario_id", EXPECTED_IDS)
def test_run_scenario_matches_fixture_expected_states(scenario_id):
    raw = load_scenario(scenario_id)
    result = replay.run_scenario(scenario_id)

    assert result["id"] == raw["id"]
    assert result["title"] == raw["title"]
    assert result["label"] == raw["label"]
    assert result["startsAt"] == raw["startAt"]
    assert result["expectedStates"] == [entry["state"] for entry in raw["expected"]]
    assert [tick["seq"] for tick in result["ticks"]] == list(
        range(1, len(raw["timeline"]) + 1)
    )
    assert [tick["atSec"] for tick in result["ticks"]] == [
        event["atSec"] for event in raw["timeline"]
    ]
    assert [tick["decision"]["state"] for tick in result["ticks"]] == result["expectedStates"]
    for tick, expected in zip(result["ticks"], raw["expected"]):
        assert tick["decision"]["state"] == expected["state"], expected["note"]


@pytest.mark.parametrize("scenario_id", EXPECTED_IDS)
def test_replay_matches_the_golden_test_runner_tick_for_tick(scenario_id):
    scenario = next(sc for sc in load_scenario_files() if sc.id == scenario_id)
    golden = golden_run_scenario(scenario)
    result = replay.run_scenario(scenario_id)

    assert len(result["ticks"]) == len(golden.ticks)
    for golden_tick, tick in zip(golden.ticks, result["ticks"]):
        assert tick["decision"] == golden_tick.decision.model_dump(by_alias=True, mode="json")
        assert tick["at"] == golden_tick.now
        assert tick["atSec"] == golden_tick.at_sec


def test_run_scenario_is_deterministic_json_safe_and_alias_aware():
    first = replay.run_scenario("fog-morning-ndls")
    second = replay.run_scenario("fog-ndls")
    assert first == second
    assert first["id"] == "fog-morning-ndls"
    json.dumps(first)
    for tick in first["ticks"]:
        decision = tick["decision"]
        assert set(decision) == CANONICAL_DECISION_KEYS
        assert "confidence" not in decision
        assert isinstance(decision["alternatives"], list)
        assert decision["nextService"] is None or isinstance(decision["nextService"], dict)
        assert isinstance(tick["at"], float)
        assert tick["at"] == first["startEpoch"] + tick["atSec"]


def test_replay_payload_carries_provenance_and_trip_legs():
    result = replay.run_scenario("tight-change-howrah")
    provenance = result["provenance"]
    for key in ("source", "licence", "status", "date"):
        assert isinstance(provenance[key], str) and provenance[key]
    assert result["changeStation"] == "HWH"
    assert result["changeStationName"] == "Howrah Jn"
    assert result["legs"]["leg1"]["trainNo"] == "12837"
    assert result["legs"]["leg2"]["trainNo"] == "12840"
    assert result["legs"]["leg1"]["to"] == "HWH"
    assert result["legs"]["leg2"]["from"] == "HWH"


def test_scenario_replay_exposes_models_for_the_worker():
    rep = replay.scenario_replay("fog-ndls")
    assert len(rep.ticks) == 7
    assert rep.ticks[0].snapshot.evidence_seq == 1
    assert rep.ticks[0].memory.state == "SAFE"
    assert rep.ticks[1].memory.state == "WATCH"
    assert rep.ticks[-1].decision.state == "MISSED"
    assert rep.ticks[-1].at - rep.start_at == rep.ticks[-1].at_sec
