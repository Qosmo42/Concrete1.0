import pytest

from app import trips as trips_mod
from app.adapters import replay
from app.engine import ist_to_epoch
from app.store import get_store, reset_store
from app.worker import alert as alert_worker

T0 = 1_800_000_000.0
DEMO_ID = "demo-fog-morning-ndls"

ENV_TO_CLEAR = (
    "TABLE_NAME",
    "SNS_TOPIC_ARN",
    "RAILRADAR_KEY",
    "PUBLIC_WEB_URL",
    "QUIET_HOURS_IST",
    "ALLOWED_ORIGINS",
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


def _decisions(scenario_id="fog-morning-ndls"):
    ticks = replay.scenario_replay(scenario_id).ticks
    return [tick.decision.model_dump(by_alias=True, mode="json") for tick in ticks]


def _seed(store):
    trips_mod.ensure_demo_trips(store, T0)
    return _decisions()


def test_sends_on_transition_and_never_resends_a_duplicate(memory_store, sns):
    decisions = _seed(memory_store)
    watch = decisions[1]  # WATCH at atSec 120
    assert watch["state"] == "WATCH"

    event = {"tripId": DEMO_ID, "decision": watch, "prevState": "SAFE", "now": T0 + 120}
    first = alert_worker.handler(event, None)
    assert first == {"ok": True, "sent": True, "reason": "sent"}
    assert len(sns.published) == 1
    message = sns.published[0]
    assert message["TopicArn"].endswith("fog-mode-alerts")
    assert message["Subject"] == "Fog Mode: connection is tight · NDLS · Leg-1 data 0 min old"
    assert len(message["Subject"]) <= 100
    assert "Leg-1 data 0 min old; leg 2 is timetable." in message["Message"]
    assert "you will miss" not in message["Message"].lower()

    memory = memory_store.get_memory(DEMO_ID)
    assert memory["lastAlertState"] == "WATCH"
    assert memory["lastAlertAt"] == T0 + 120
    assert memory["state"] == "SAFE"  # the alert worker never rewrites the evaluated state

    # Duplicate delivery of the same event: policy blocks on lastAlertState.
    duplicate = alert_worker.handler(event, None)
    assert duplicate == {"ok": True, "sent": False, "reason": "already_alerted"}
    assert len(sns.published) == 1

    # With prevState equal to the new state there is no transition at all.
    same_state = alert_worker.handler({**event, "prevState": "WATCH"}, None)
    assert same_state == {"ok": True, "sent": False, "reason": "no_transition"}
    assert len(sns.published) == 1

    # force bypasses the policy and sends again.
    forced = alert_worker.handler({**event, "force": True}, None)
    assert forced == {"ok": True, "sent": True, "reason": "sent"}
    assert len(sns.published) == 2


def test_loads_latest_decision_and_applies_cooldown_and_escalation(memory_store, sns):
    decisions = _seed(memory_store)
    watch, at_risk, missed = decisions[1], decisions[2], decisions[6]
    assert at_risk["state"] == "AT_RISK" and missed["state"] == "MISSED"

    # Latest decision from the store is the last seeded tick (MISSED); replace it with AT_RISK.
    memory_store.delete_decisions(DEMO_ID)
    memory_store.put_decision(DEMO_ID, 2, at_risk, at=T0 + 240, at_sec=240)

    loaded = alert_worker.handler({"tripId": DEMO_ID, "now": T0 + 240}, None)
    assert loaded == {"ok": True, "sent": True, "reason": "sent"}
    assert "connection at risk · NDLS" in sns.published[-1]["Subject"]
    memory = memory_store.get_memory(DEMO_ID)
    assert memory["lastAlertState"] == "AT_RISK"
    assert memory["lastAlertAt"] == T0 + 240

    # Downgrade to WATCH 60 s later: inside the 10-min cooldown -> suppressed.
    downgrade = alert_worker.handler(
        {"tripId": DEMO_ID, "decision": watch, "prevState": "AT_RISK", "now": T0 + 300}, None
    )
    assert downgrade == {"ok": True, "sent": False, "reason": "cooldown"}
    assert len(sns.published) == 1

    # Escalation to MISSED 60 s later bypasses the cooldown and sends once.
    escalate = {"tripId": DEMO_ID, "decision": missed, "prevState": "AT_RISK", "now": T0 + 300}
    escalated = alert_worker.handler(escalate, None)
    assert escalated == {"ok": True, "sent": True, "reason": "sent"}
    assert len(sns.published) == 2
    assert "connection likely missed · NDLS" in sns.published[-1]["Subject"]
    assert "you'd have needed platform 12 by 06:48 IST." in sns.published[-1]["Message"]
    memory = memory_store.get_memory(DEMO_ID)
    assert memory["lastAlertState"] == "MISSED"
    assert memory["lastAlertAt"] == T0 + 300

    # MISSED follow-up is sent once: duplicate and repeated events send nothing.
    assert alert_worker.handler(escalate, None) == {
        "ok": True,
        "sent": False,
        "reason": "already_alerted",
    }
    assert alert_worker.handler({**escalate, "prevState": "MISSED"}, None) == {
        "ok": True,
        "sent": False,
        "reason": "no_transition",
    }
    assert len(sns.published) == 2


def test_safe_and_unknown_states_never_alert(memory_store, sns):
    decisions = _seed(memory_store)
    safe = decisions[0]
    unknown = dict(safe, state="UNKNOWN")
    for state_body in (safe, unknown):
        result = alert_worker.handler(
            {"tripId": DEMO_ID, "decision": state_body, "prevState": "WATCH", "now": T0}, None
        )
        assert result == {"ok": True, "sent": False, "reason": "state_not_alertable"}
    assert sns.published == []


def test_log_only_mode_without_topic_persists_markers(memory_store, monkeypatch):
    monkeypatch.delenv("SNS_TOPIC_ARN", raising=False)
    decisions = _seed(memory_store)
    watch = decisions[1]
    event = {"tripId": DEMO_ID, "decision": watch, "prevState": "SAFE", "now": T0 + 120}
    result = alert_worker.handler(event, None)
    assert result == {"ok": True, "sent": False, "reason": "log_only"}
    memory = memory_store.get_memory(DEMO_ID)
    assert memory["lastAlertState"] == "WATCH"
    assert memory["lastAlertAt"] == T0 + 120
    assert alert_worker.handler(event, None) == {
        "ok": True,
        "sent": False,
        "reason": "already_alerted",
    }


def test_sns_failure_does_not_mark_delivered_and_retry_sends(memory_store, sns, monkeypatch):
    decisions = _seed(memory_store)
    watch = decisions[1]
    event = {"tripId": DEMO_ID, "decision": watch, "prevState": "SAFE", "now": T0 + 120}

    broken = FakeSns(fail=True)
    monkeypatch.setattr("app.alerts._default_sns_client", lambda: broken)
    failed = alert_worker.handler(event, None)
    assert failed == {"ok": False, "sent": False, "reason": "sns_error"}
    memory = memory_store.get_memory(DEMO_ID)
    assert memory.get("lastAlertState") is None
    assert memory.get("lastAlertAt") is None

    # Retry with a working SNS delivers exactly once.
    working = FakeSns()
    monkeypatch.setattr("app.alerts._default_sns_client", lambda: working)
    retried = alert_worker.handler(event, None)
    assert retried == {"ok": True, "sent": True, "reason": "sent"}
    assert len(working.published) == 1
    memory = memory_store.get_memory(DEMO_ID)
    assert memory["lastAlertState"] == "WATCH"
    assert alert_worker.handler(event, None) == {
        "ok": True,
        "sent": False,
        "reason": "already_alerted",
    }
    assert len(working.published) == 1


def test_quiet_hours_hold_watch_but_not_at_risk(memory_store, sns, monkeypatch):
    monkeypatch.setenv("QUIET_HOURS_IST", "23:00-07:00")
    decisions = _seed(memory_store)
    night = ist_to_epoch(2026, 12, 21, 2, 0, 0)
    held = alert_worker.handler(
        {"tripId": DEMO_ID, "decision": decisions[1], "prevState": "SAFE", "now": night}, None
    )
    assert held == {"ok": True, "sent": False, "reason": "quiet_hours"}
    sent = alert_worker.handler(
        {"tripId": DEMO_ID, "decision": decisions[2], "prevState": "SAFE", "now": night}, None
    )
    assert sent == {"ok": True, "sent": True, "reason": "sent"}
    assert len(sns.published) == 1


def test_event_validation_edges(memory_store, sns):
    assert alert_worker.handler(None, None) == {
        "ok": False,
        "sent": False,
        "reason": "missing_trip_id",
    }
    assert alert_worker.handler({}, None) == {
        "ok": False,
        "sent": False,
        "reason": "missing_trip_id",
    }
    assert alert_worker.handler("not-a-dict", None) == {
        "ok": False,
        "sent": False,
        "reason": "missing_trip_id",
    }
    assert alert_worker.handler({"tripId": "trip-missing"}, None) == {
        "ok": False,
        "sent": False,
        "reason": "trip_not_found",
    }

    _seed(memory_store)
    memory_store.delete_decisions(DEMO_ID)
    assert alert_worker.handler({"tripId": DEMO_ID, "now": T0}, None) == {
        "ok": False,
        "sent": False,
        "reason": "no_decision",
    }
    # Malformed inline decision falls back to the store, which is empty -> no_decision.
    assert alert_worker.handler(
        {"tripId": DEMO_ID, "decision": {"state": "AT_RISK"}, "now": T0}, None
    ) == {"ok": False, "sent": False, "reason": "no_decision"}
    assert sns.published == []
