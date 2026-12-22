import json
from datetime import UTC, datetime, timedelta

import pytest

from app import trips as trips_mod
from app.adapters import replay
from app.adapters.errors import AdapterUnavailable
from app.engine import EvaluateMemory, FeedObservation, parse_ist_iso
from app.store import MemoryStore, get_store, reset_store, set_store
from app.worker import evaluate as worker

T0 = 1_800_000_000.0

ENV_TO_CLEAR = (
    "TABLE_NAME",
    "SNS_TOPIC_ARN",
    "RAILRADAR_KEY",
    "PUBLIC_WEB_URL",
    "QUIET_HOURS_IST",
    "ALLOWED_ORIGINS",
    "EVAL_LOOKAHEAD_MIN",
)


class FakeSns:
    def __init__(self, fail=False):
        self.published = []
        self.fail = fail

    def publish(self, **kwargs):
        if self.fail:
            raise RuntimeError("sns is down")
        self.published.append(kwargs)
        return {"MessageId": f"m-{len(self.published)}"}


@pytest.fixture()
def memory_store(monkeypatch):
    monkeypatch.setenv("FOGMODE_ENV", "dev")
    for name in ENV_TO_CLEAR:
        monkeypatch.delenv(name, raising=False)
    reset_store()
    yield get_store()
    reset_store()


@pytest.fixture()
def sns(monkeypatch):
    fake = FakeSns()
    monkeypatch.setenv("SNS_TOPIC_ARN", "arn:aws:sns:ap-south-1:123456789012:fog-mode-alerts")
    monkeypatch.setattr("app.alerts._default_sns_client", lambda: fake)
    return fake


def _today_ist() -> str:
    return (datetime.now(UTC) + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")


def _live_payload():
    day = _today_ist()
    return {
        "legs": [
            {"trainNo": "12952", "from": "GZB", "to": "NDLS",
             "departureDate": day, "departureTime": "05:40"},
            {"trainNo": "12002", "from": "NDLS", "to": "BPL",
             "departureDate": day, "departureTime": "06:50"},
        ],
        "changeStation": "NDLS",
    }


def _force_due(store, trip_id, *, due_at=1000.0, eval_start=0.0):
    trip = store.get_trip(trip_id)
    trip["dueAt"] = due_at
    trip["nextCheckAt"] = due_at
    trip["evalStartAt"] = eval_start
    store.put_trip(trip)
    return trip


def test_first_sweep_at_seed_time_has_nothing_due(memory_store, sns):
    trips_mod.ensure_demo_trips(memory_store, T0)
    result = worker.handler({"source": "scheduler", "now": T0})
    assert result["ok"] is True
    assert result["scanned"] == 0
    assert result["evaluated"] == 0
    assert result["alerts"] == 0
    assert result["errors"] == []
    assert sns.published == []


def test_sweep_advances_due_replay_ticks_and_alerts_once_per_transition(memory_store, sns):
    trips_mod.ensure_demo_trips(memory_store, T0)

    # At +120s: fog-morning tick1 (WATCH), howrah ticks1-2 (AT_RISK, AT_RISK),
    # stale-feed tick1 (WATCH), both-legs-late tick1 (AT_RISK) are due.
    result = worker.handler({"source": "scheduler", "now": T0 + 120})
    assert result["ok"] is True
    assert result["scanned"] == 4
    assert result["evaluated"] == 5  # howrah 2 + fog 1 + stale-feed 1 + both-legs-late 1
    assert result["alerts"] == 4
    assert result["conflicts"] == 0
    assert result["errors"] == []
    assert len(sns.published) == 4

    fog_trip = memory_store.get_trip("demo-fog-morning-ndls")
    fog_mem = memory_store.get_memory("demo-fog-morning-ndls")
    assert fog_trip["state"] == "WATCH"
    assert fog_trip["tickIndex"] == 2
    assert fog_trip["dueAt"] == T0 + 240
    fog_start = replay.scenario_replay("fog-morning-ndls").start_at
    howrah_start = replay.scenario_replay("tight-change-howrah").start_at
    assert fog_mem["state"] == "WATCH"
    assert fog_mem["evidenceSeq"] == 2
    assert fog_mem["lastAlertState"] == "WATCH"
    # Alert markers are stamped on the scenario clock (the engine tick time).
    assert fog_mem["lastAlertAt"] == fog_start + 120
    assert fog_mem["lastDecision"]["state"] == "WATCH"
    assert fog_mem["lastDecision"] == replay.scenario_replay("fog-morning-ndls").ticks[1].decision.model_dump(
        by_alias=True, mode="json"
    )

    howrah_trip = memory_store.get_trip("demo-tight-change-howrah")
    howrah_mem = memory_store.get_memory("demo-tight-change-howrah")
    assert howrah_trip["state"] == "AT_RISK"
    assert howrah_trip["tickIndex"] == 3
    assert howrah_trip["dueAt"] == T0 + 240
    assert howrah_mem["evidenceSeq"] == 3
    assert howrah_mem["lastAlertState"] == "AT_RISK"
    assert howrah_mem["lastAlertAt"] == howrah_start + 60

    # last-train-home's first tick is at +300s: untouched.
    last_trip = memory_store.get_trip("demo-last-train-home")
    assert last_trip["tickIndex"] == 1
    assert last_trip["dueAt"] == T0 + 300

    # Sequential duplicate scheduler delivery: nothing due, no extra alerts.
    duplicate = worker.handler({"source": "scheduler", "now": T0 + 120})
    assert duplicate["scanned"] == 0
    assert duplicate["evaluated"] == 0
    assert duplicate["alerts"] == 0
    assert len(sns.published) == 4

    subjects = [message["Subject"] for message in sns.published]
    assert any("connection at risk · HWH" in subject for subject in subjects)
    assert any("connection at risk · BSB" in subject for subject in subjects)
    assert any("connection is tight · NDLS" in subject for subject in subjects)
    assert any("connection is tight · CNB" in subject for subject in subjects)
    assert all("you will miss" not in message["Message"].lower() for message in sns.published)


def test_full_sweep_matches_expected_states_for_all_scenarios_without_double_alerts(
    memory_store, sns
):
    trips_mod.ensure_demo_trips(memory_store, T0)
    result = worker.handler({"source": "scheduler", "now": T0 + 100_000})
    assert result["ok"] is True
    assert result["scanned"] == 5
    assert result["evaluated"] == 26  # (7-1)+(4-1)+(7-1)+(9-1)+(4-1)
    assert result["alerts"] == 10
    assert result["errors"] == []
    assert result["conflicts"] == 0
    assert result["skipped"] == []
    assert len(sns.published) == 10

    for preset in trips_mod.DEMO_PRESETS:
        trip_id = preset["tripId"]
        scenario_id = preset["scenarioId"]
        expected = replay.run_scenario(scenario_id)["expectedStates"]
        records = memory_store.list_decisions(trip_id)
        assert [record["decision"]["state"] for record in records] == expected
        trip = memory_store.get_trip(trip_id)
        assert trip["state"] == expected[-1]
        assert trip["tickIndex"] == trip["tickCount"] == len(expected)
        assert trip["dueAt"] is None
        assert trip["nextCheckAt"] is None
        memory = memory_store.get_memory(trip_id)
        assert memory["evidenceSeq"] == len(expected)
        assert memory["state"] == expected[-1]

    # Duplicate scheduler event after completion: nothing due, no double alerts.
    for offset in (100_000, 100_060):
        again = worker.handler({"source": "scheduler", "now": T0 + offset})
        assert again["scanned"] == 0
        assert again["evaluated"] == 0
        assert again["alerts"] == 0
    assert len(sns.published) == 10

    # SNS messages respect the no-false-certainty wording rule.
    for message in sns.published:
        assert len(message["Subject"]) <= 100
        assert "you will miss" not in (message["Subject"] + message["Message"]).lower()
        assert message["TopicArn"].endswith("fog-mode-alerts")


def test_duplicate_event_after_worker_crash_does_not_reapply_or_realert(memory_store, sns):
    # Simulate a crash between the memory write and the META tickIndex write.
    trip = trips_mod.seed_replay_trip(
        memory_store,
        trip_id="r1",
        token="tok",
        scenario_id="fog-morning-ndls",
        now=T0,
        is_demo=False,
    )["trip"]
    assert trip["tickIndex"] == 1
    first = worker.handler({"now": T0 + 120})
    assert first["evaluated"] == 1
    assert first["alerts"] == 1
    # Roll the trip cursor back while memory already has tick 1 applied.
    stale_trip = memory_store.get_trip("r1")
    stale_trip["tickIndex"] = 1
    stale_trip["dueAt"] = T0 + 120
    stale_trip["nextCheckAt"] = T0 + 120
    memory_store.put_trip(stale_trip)

    replay_result = worker.handler({"now": T0 + 120})
    assert replay_result["evaluated"] == 0
    assert replay_result["alerts"] == 0
    assert replay_result["errors"] == []
    assert len(sns.published) == 1
    memory = memory_store.get_memory("r1")
    assert memory["evidenceSeq"] == 2
    assert memory["state"] == "WATCH"
    cursor = memory_store.get_trip("r1")
    assert cursor["tickIndex"] == 2
    assert cursor["dueAt"] == T0 + 240


def test_conditional_write_conflict_skips_tick_and_leaves_trip_due(memory_store, sns, monkeypatch):
    scenario_store = MemoryStore()
    set_store(scenario_store)
    trips_mod.seed_replay_trip(
        scenario_store,
        trip_id="r-howrah",
        token="tok",
        scenario_id="tight-change-howrah",
        now=T0,
        is_demo=False,
    )
    original = scenario_store.put_memory_if_seq
    calls = {"n": 0}

    def flaky_put(trip_id, memory, expected_prev_seq):
        calls["n"] += 1
        if calls["n"] == 1:
            return False
        return original(trip_id, memory, expected_prev_seq)

    monkeypatch.setattr(scenario_store, "put_memory_if_seq", flaky_put)

    conflicted = worker.handler({"now": T0 + 60})
    assert conflicted["ok"] is True
    assert conflicted["scanned"] == 1
    assert conflicted["evaluated"] == 0
    assert conflicted["alerts"] == 0
    assert conflicted["conflicts"] == 1
    assert conflicted["errors"] == []
    assert sns.published == []

    trip = scenario_store.get_trip("r-howrah")
    assert trip["tickIndex"] == 1
    assert trip["dueAt"] == T0 + 60
    assert trip["state"] == "WATCH"
    memory = scenario_store.get_memory("r-howrah")
    assert memory["evidenceSeq"] == 1
    assert memory["state"] == "WATCH"
    assert memory.get("lastAlertState") is None
    assert len(scenario_store.list_decisions("r-howrah")) == 4  # seeded timeline, nothing appended

    # The next sweep retries the still-due tick and succeeds.
    retried = worker.handler({"now": T0 + 60})
    assert retried["evaluated"] == 1
    assert retried["alerts"] == 1
    assert retried["conflicts"] == 0
    assert len(sns.published) == 1
    memory = scenario_store.get_memory("r-howrah")
    assert memory["evidenceSeq"] == 2
    assert memory["state"] == "AT_RISK"
    assert memory["lastAlertState"] == "AT_RISK"
    assert memory["lastAlertAt"] == replay.scenario_replay("tight-change-howrah").start_at + 60
    trip = scenario_store.get_trip("r-howrah")
    assert trip["tickIndex"] == 2
    assert trip["dueAt"] == T0 + 120
    set_store(memory_store)


def test_out_of_order_old_evidence_does_not_regress_state(memory_store, sns):
    scenario_store = MemoryStore()
    set_store(scenario_store)
    trips_mod.seed_replay_trip(
        scenario_store,
        trip_id="r-fog",
        token="tok",
        scenario_id="fog-morning-ndls",
        now=T0,
        is_demo=False,
    )
    ticks = replay.scenario_replay("fog-morning-ndls").ticks
    newer = ticks[2].decision  # AT_RISK at atSec 240
    assert newer.state == "AT_RISK"
    scenario_store.delete_decisions("r-fog")
    scenario_store.put_decision(
        "r-fog", 99, newer.model_dump(by_alias=True, mode="json"), at=T0 + 240, at_sec=240
    )
    newer_memory = EvaluateMemory(
        state="AT_RISK",
        evidence_seq=99,
        last_alert_at=T0 + 240,
        last_alert_state="AT_RISK",
        last_decision=newer,
    )
    scenario_store.put_memory(
        "r-fog", newer_memory.model_dump(by_alias=True, mode="json")
    )
    trip = scenario_store.get_trip("r-fog")
    trip.update(
        tickIndex=1, dueAt=T0 + 120, nextCheckAt=T0 + 120, state="AT_RISK"
    )
    scenario_store.put_trip(trip)

    result = worker.handler({"now": T0 + 200})
    assert result["evaluated"] == 0
    assert result["alerts"] == 0
    assert result["errors"] == []
    assert sns.published == []

    # State, memory and stored decisions are unchanged (no regression to WATCH/SAFE).
    memory = scenario_store.get_memory("r-fog")
    assert memory["state"] == "AT_RISK"
    assert memory["evidenceSeq"] == 99
    assert memory["lastAlertState"] == "AT_RISK"
    records = scenario_store.list_decisions("r-fog")
    assert len(records) == 1
    assert records[0]["seq"] == 99
    assert records[0]["decision"]["state"] == "AT_RISK"
    assert scenario_store.get_latest_decision("r-fog")["state"] == "AT_RISK"
    trip = scenario_store.get_trip("r-fog")
    assert trip["state"] == "AT_RISK"
    # The stale tick was skipped; the cursor now points at the next (not yet due) tick.
    assert trip["tickIndex"] == 2
    assert trip["dueAt"] == T0 + 240
    set_store(memory_store)


def test_live_trip_without_key_is_skipped_with_backoff(memory_store, sns):
    created = trips_mod.create_live_trip(
        memory_store, _live_payload(), parse_ist_iso("2026-12-20T04:00:00+05:30")
    )
    trip_id = created["trip"]["id"]
    _force_due(memory_store, trip_id, due_at=1000.0, eval_start=0.0)

    result = worker.handler({"now": 2000.0})
    assert result["ok"] is True
    assert result["scanned"] == 1
    assert result["evaluated"] == 0
    assert result["alerts"] == 0
    assert result["errors"] == []
    assert result["skipped"] == [{"tripId": trip_id, "reason": "no_live_key"}]
    assert sns.published == []

    trip = memory_store.get_trip(trip_id)
    assert trip["dueAt"] == 2000.0 + 300
    assert trip["nextCheckAt"] == 2000.0 + 300
    assert trip["state"] == "UNKNOWN"
    memory = memory_store.get_memory(trip_id)
    assert memory["evidenceSeq"] == 1
    assert memory["state"] == "UNKNOWN"
    assert len(memory_store.list_decisions(trip_id)) == 1


def test_live_trip_adapter_unavailable_backs_off_without_state_change(
    memory_store, sns, monkeypatch
):
    monkeypatch.setenv("RAILRADAR_KEY", "test-key")
    created = trips_mod.create_live_trip(
        memory_store, _live_payload(), parse_ist_iso("2026-12-20T04:00:00+05:30")
    )
    trip_id = created["trip"]["id"]
    _force_due(memory_store, trip_id, due_at=1000.0, eval_start=0.0)

    def unavailable(*args, **kwargs):
        raise AdapterUnavailable("timeout", "RailRadar request timed out")

    monkeypatch.setattr(worker.railradar, "fetch_train_live", unavailable)

    result = worker.handler({"now": 2000.0})
    assert result["ok"] is True
    assert result["scanned"] == 1
    assert result["evaluated"] == 0
    assert result["alerts"] == 0
    assert result["errors"] == []
    assert result["skipped"] == [{"tripId": trip_id, "reason": "adapter_unavailable:timeout"}]
    assert sns.published == []

    trip = memory_store.get_trip(trip_id)
    assert trip["dueAt"] == 2000.0 + 120  # stale backoff: 2 min first
    assert trip["nextCheckAt"] == 2000.0 + 120
    assert trip["state"] == "UNKNOWN"
    memory = memory_store.get_memory(trip_id)
    assert memory["evidenceSeq"] == 1
    assert memory["state"] == "UNKNOWN"
    assert len(memory_store.list_decisions(trip_id)) == 1


def test_live_trip_with_mocked_adapters_evaluates_persists_and_alerts(
    memory_store, sns, monkeypatch
):
    monkeypatch.setenv("RAILRADAR_KEY", "SECRET-KEY-VALUE")
    created = trips_mod.create_live_trip(
        memory_store, _live_payload(), parse_ist_iso("2026-12-20T04:00:00+05:30")
    )
    trip_id = created["trip"]["id"]
    _force_due(memory_store, trip_id, due_at=1000.0, eval_start=0.0)

    obs1 = FeedObservation(
        train_no="12952",
        source="railradar",
        observed_at=1985.0,
        delay_min=30,
        type="observed",
        platform=2,
        status="running",
        start_date="2026-12-20",
    )
    obs2 = FeedObservation(
        train_no="12002",
        source="railradar",
        observed_at=1985.0,
        delay_min=0,
        dep_delay_min=0,
        type="observed",
        platform=5,
        status="running",
        start_date="2026-12-20",
    )
    calls = []

    def fake_fetch(train_no, *, station=None, date=None):
        calls.append((train_no, station, date))
        return obs1 if train_no == "12952" else obs2

    monkeypatch.setattr(worker.railradar, "fetch_train_live", fake_fetch)
    monkeypatch.setattr(worker.weather, "fetch_fog_observation", lambda station, now: None)

    result = worker.handler({"now": 2000.0})
    assert result["ok"] is True
    assert result["scanned"] == 1
    assert result["evaluated"] == 1
    assert result["alerts"] == 1
    assert result["errors"] == []
    assert result["skipped"] == []
    assert len(calls) == 2
    assert calls[0][0] == "12952" and calls[0][1] == "NDLS"
    assert calls[1][0] == "12002" and calls[1][1] == "NDLS"

    decision = memory_store.get_latest_decision(trip_id)
    assert decision["state"] == "AT_RISK"
    assert decision["provenance"]["label"] == "LIVE"
    assert decision["slackSec"] == 600 - 720  # 40 min gap - 30 min delay - 12 min NDLS walk
    assert decision["parts"]["staleSec"] == 15
    # Timetable candidates from the trip are evaluated: earliest catchable first, max 3 listed.
    assert decision["nextService"]["trainNo"] == "12004"
    assert [alt["trainNo"] for alt in decision["alternatives"]] == ["12004", "12006", "12008"]
    assert all(alt["status"] == "catchable" for alt in decision["alternatives"])

    memory = memory_store.get_memory(trip_id)
    assert memory["evidenceSeq"] == 2
    assert memory["state"] == "AT_RISK"
    assert memory["lastAlertState"] == "AT_RISK"
    assert memory["lastAlertAt"] == 2000.0
    trip = memory_store.get_trip(trip_id)
    assert trip["state"] == "AT_RISK"
    assert trip["changePlatform"] == 5
    assert trip["dueAt"] == decision["nextCheckAt"]
    assert "SECRET-KEY-VALUE" not in json.dumps(decision)
    assert "SECRET-KEY-VALUE" not in json.dumps(trip)

    feeds = memory_store.list_feeds("12952", "2026-12-20")
    assert len(feeds) == 1
    assert feeds[0]["delayMin"] == 30
    assert memory_store.get_params("NDLS") is not None

    assert len(sns.published) == 1
    message = sns.published[0]
    assert "connection at risk · NDLS" in message["Subject"]
    assert "Leg-1 data 0 min old" in message["Subject"]
    assert "If you're on platform 5 by" in message["Message"]
    assert "You will miss" not in message["Message"]

    # Duplicate scheduler event: trip is no longer due -> no double alert.
    duplicate = worker.handler({"now": 2000.0})
    assert duplicate["scanned"] == 0
    assert duplicate["alerts"] == 0
    assert len(sns.published) == 1


def test_live_trip_outside_eval_window_is_rescheduled(memory_store, sns):
    created = trips_mod.create_live_trip(
        memory_store, _live_payload(), parse_ist_iso("2026-12-20T04:00:00+05:30")
    )
    trip_id = created["trip"]["id"]
    _force_due(memory_store, trip_id, due_at=1000.0, eval_start=10_000.0)

    result = worker.handler({"now": 5000.0})
    assert result["scanned"] == 1
    assert result["evaluated"] == 0
    assert result["alerts"] == 0
    assert result["skipped"] == []
    trip = memory_store.get_trip(trip_id)
    assert trip["dueAt"] == 10_000.0
    assert trip["nextCheckAt"] == 10_000.0
    assert sns.published == []


def test_live_trip_past_grace_is_retired_from_the_due_index(memory_store, sns):
    created = trips_mod.create_live_trip(
        memory_store, _live_payload(), parse_ist_iso("2026-12-20T04:00:00+05:30")
    )
    trip_id = created["trip"]["id"]
    trip = _force_due(memory_store, trip_id, due_at=1000.0, eval_start=0.0)
    late_now = trip["legs"][1]["schedDep"] + worker.LIVE_GRACE_SEC + 1
    result = worker.handler({"now": late_now})
    assert result["scanned"] == 1
    assert result["evaluated"] == 0
    assert result["alerts"] == 0
    refreshed = memory_store.get_trip(trip_id)
    assert refreshed["dueAt"] is None
    assert refreshed["nextCheckAt"] is None


def test_sns_failure_is_collected_and_alert_markers_stay_unset(monkeypatch):
    monkeypatch.setenv("FOGMODE_ENV", "dev")
    for name in ENV_TO_CLEAR:
        monkeypatch.delenv(name, raising=False)
    reset_store()
    scenario_store = MemoryStore()
    set_store(scenario_store)
    failing = FakeSns(fail=True)
    monkeypatch.setenv("SNS_TOPIC_ARN", "arn:aws:sns:ap-south-1:123456789012:fog-mode-alerts")
    monkeypatch.setattr("app.alerts._default_sns_client", lambda: failing)
    trips_mod.seed_replay_trip(
        scenario_store,
        trip_id="r-fog",
        token="tok",
        scenario_id="fog-morning-ndls",
        now=T0,
        is_demo=False,
    )

    result = worker.handler({"now": T0 + 120})
    assert result["ok"] is True
    assert result["evaluated"] == 1
    assert result["alerts"] == 0
    assert result["errors"] == [{"tripId": "r-fog", "error": "sns_error"}]
    memory = scenario_store.get_memory("r-fog")
    assert memory["state"] == "WATCH"
    assert memory["evidenceSeq"] == 2
    assert memory.get("lastAlertState") is None
    assert memory.get("lastAlertAt") is None
    trip = scenario_store.get_trip("r-fog")
    assert trip["tickIndex"] == 2

    # Retrying the alert later (fixing SNS) still delivers because markers were not set.
    working = FakeSns()
    monkeypatch.setattr("app.alerts._default_sns_client", lambda: working)
    from app.worker import alert as alert_worker

    retried = alert_worker.handler(
        {"tripId": "r-fog", "prevState": "SAFE", "now": T0 + 125}
    )
    assert retried == {"ok": True, "sent": True, "reason": "sent"}
    assert len(working.published) == 1
    reset_store()


def test_per_trip_error_is_collected_and_other_trips_continue(memory_store, sns, monkeypatch):
    trips_mod.ensure_demo_trips(memory_store, T0)
    original = worker._process_replay_trip

    def flaky(store, trip, now, counts, errors):
        if trip.get("tripId") == "demo-fog-morning-ndls":
            raise RuntimeError("boom with detail")
        return original(store, trip, now, counts, errors)

    monkeypatch.setattr(worker, "_process_replay_trip", flaky)
    result = worker.handler({"now": T0 + 100_000})
    assert result["ok"] is True
    assert result["errors"] == [{"tripId": "demo-fog-morning-ndls", "error": "RuntimeError"}]
    assert "boom" not in json.dumps(result)
    assert result["evaluated"] == 20
    assert result["alerts"] == 7
    assert memory_store.get_trip("demo-fog-morning-ndls")["tickIndex"] == 1
    assert memory_store.get_trip("demo-stale-feed")["tickIndex"] == 9


def test_sweep_reports_list_due_failure_without_raising(memory_store, monkeypatch):
    def broken(now):
        raise RuntimeError("table down")

    monkeypatch.setattr(memory_store, "list_due", broken)
    result = worker.handler({"now": T0})
    assert result["ok"] is False
    assert result["scanned"] == 0
    assert result["errors"] == [{"error": "RuntimeError"}]


def test_handler_tolerates_none_event_and_context(memory_store):
    result = worker.handler(None, None)
    assert result["ok"] is True
    assert {"scanned", "evaluated", "alerts", "errors"} <= set(result)
