import pytest
from conftest import T0, make_snapshot

from app import alerts
from app.engine import EvaluateMemory, evaluate, ist_to_epoch


def _decision(state="AT_RISK", **parts_overrides):
    base = evaluate(make_snapshot(), T0, None)
    update = {"state": state}
    if parts_overrides:
        update["parts"] = base.parts.model_copy(update=parts_overrides)
    return base.model_copy(update=update)


def test_never_alerts_for_safe_unknown_or_same_state():
    assert alerts.should_alert(None, _decision("SAFE"), 1000.0) is False
    assert alerts.alert_reason(None, _decision("SAFE"), 1000.0) == "state_not_alertable"
    assert alerts.should_alert(None, _decision("UNKNOWN"), 1000.0) is False
    assert alerts.alert_reason(None, _decision("UNKNOWN"), 1000.0) == "state_not_alertable"

    for state in ("WATCH", "AT_RISK", "MISSED"):
        mem = EvaluateMemory(state=state)
        assert alerts.should_alert(mem, _decision(state), 1000.0) is False
        assert alerts.alert_reason(mem, _decision(state), 1000.0) == "no_transition"


@pytest.mark.parametrize(
    ("prev", "new"),
    [
        (None, "WATCH"),
        ("SAFE", "WATCH"),
        ("UNKNOWN", "WATCH"),
        ("WATCH", "AT_RISK"),
        ("SAFE", "AT_RISK"),
        ("AT_RISK", "MISSED"),
        ("WATCH", "MISSED"),
        ("SAFE", "MISSED"),
    ],
)
def test_alerts_on_transitions_to_watch_at_risk_or_missed(prev, new):
    mem = EvaluateMemory(state=prev)
    assert alerts.alert_reason(mem, _decision(new), 5000.0) == "eligible"
    assert alerts.should_alert(mem, _decision(new), 5000.0) is True


def test_transition_to_safe_or_unknown_never_alerts():
    for prev in ("WATCH", "AT_RISK"):
        assert alerts.should_alert(EvaluateMemory(state=prev), _decision("SAFE"), 5000.0) is False
        assert alerts.should_alert(EvaluateMemory(state=prev), _decision("UNKNOWN"), 5000.0) is False


def test_cooldown_10_minutes_blocks_downgrade_but_escalation_bypasses():
    # AT_RISK -> WATCH inside the cooldown: suppressed.
    mem = EvaluateMemory(state="AT_RISK", last_alert_state="AT_RISK", last_alert_at=1000.0)
    assert alerts.alert_reason(mem, _decision("WATCH"), 1000.0 + 599) == "cooldown"
    assert alerts.should_alert(mem, _decision("WATCH"), 1000.0 + 599) is False
    # At exactly 600 s the cooldown has expired.
    assert alerts.alert_reason(mem, _decision("WATCH"), 1000.0 + 600) == "eligible"

    # WATCH -> AT_RISK inside the cooldown: escalation bypasses.
    mem = EvaluateMemory(state="WATCH", last_alert_state="WATCH", last_alert_at=1000.0)
    assert alerts.alert_reason(mem, _decision("AT_RISK"), 1060.0) == "eligible"

    # AT_RISK -> MISSED inside the cooldown: higher severity bypasses.
    mem = EvaluateMemory(state="AT_RISK", last_alert_state="AT_RISK", last_alert_at=1000.0)
    assert alerts.alert_reason(mem, _decision("MISSED"), 1060.0) == "eligible"

    # WATCH -> MISSED inside the cooldown: bypasses.
    mem = EvaluateMemory(state="WATCH", last_alert_state="WATCH", last_alert_at=1000.0)
    assert alerts.alert_reason(mem, _decision("MISSED"), 1010.0) == "eligible"


def test_duplicate_delivery_does_not_resend():
    # First WATCH alert is eligible from SAFE.
    mem_before = EvaluateMemory(state="SAFE")
    assert alerts.should_alert(mem_before, _decision("WATCH"), 1000.0) is True
    # After delivery memory records the alerted state.
    mem_after = EvaluateMemory(state="WATCH", last_alert_state="WATCH", last_alert_at=1000.0)
    assert alerts.should_alert(mem_after, _decision("WATCH"), 1000.0) is False
    assert alerts.alert_reason(mem_after, _decision("WATCH"), 1000.0) == "no_transition"
    # Even a replayed copy of the previous memory does not re-send the same state.
    stale_copy = EvaluateMemory(state="SAFE", last_alert_state="WATCH", last_alert_at=1000.0)
    assert alerts.alert_reason(stale_copy, _decision("WATCH"), 1010.0) == "already_alerted"

    # Re-entry after a lower state was alerted is allowed (not blocked by lastAlertState).
    reentry = EvaluateMemory(state="WATCH", last_alert_state="WATCH", last_alert_at=1000.0)
    assert alerts.alert_reason(reentry, _decision("AT_RISK"), 1700.0) == "eligible"


def test_missed_follow_up_is_sent_once():
    mem = EvaluateMemory(state="AT_RISK", last_alert_state="AT_RISK", last_alert_at=0.0)
    missed = _decision("MISSED")
    assert alerts.should_alert(mem, missed, 3600.0) is True

    # After the MISSED alert has been delivered, a second evaluation sends nothing.
    delivered = EvaluateMemory(state="MISSED", last_alert_state="MISSED", last_alert_at=3600.0)
    assert alerts.should_alert(delivered, missed, 3600.0) is False
    assert alerts.should_alert(delivered, missed, 4000.0) is False

    # A stale copy of the pre-MISSED memory (duplicate event) is blocked by lastAlertState.
    stale_copy = EvaluateMemory(state="AT_RISK", last_alert_state="MISSED", last_alert_at=3600.0)
    assert alerts.alert_reason(stale_copy, missed, 3660.0) == "already_alerted"


def test_quiet_hours_hold_watch_but_allow_escalations(monkeypatch):
    monkeypatch.setenv("QUIET_HOURS_IST", "23:00-07:00")
    night = ist_to_epoch(2026, 12, 21, 2, 0, 0)  # 02:00 IST, inside 23:00-07:00
    day = ist_to_epoch(2026, 12, 21, 12, 0, 0)

    safe = EvaluateMemory(state="SAFE")
    assert alerts.alert_reason(safe, _decision("WATCH"), night) == "quiet_hours"
    assert alerts.should_alert(safe, _decision("WATCH"), night) is False
    # AT_RISK / MISSED escalations bypass quiet hours.
    assert alerts.should_alert(safe, _decision("AT_RISK"), night) is True
    assert alerts.should_alert(EvaluateMemory(state="WATCH"), _decision("MISSED"), night) is True
    # Outside the window WATCH is eligible again.
    assert alerts.alert_reason(safe, _decision("WATCH"), day) == "eligible"
    # Window wraps midnight: 23:30 is inside, 07:00 is outside.
    assert alerts.alert_reason(safe, _decision("WATCH"), ist_to_epoch(2026, 12, 20, 23, 30, 0)) == (
        "quiet_hours"
    )
    assert alerts.alert_reason(safe, _decision("WATCH"), ist_to_epoch(2026, 12, 21, 7, 0, 0)) == (
        "eligible"
    )


def test_quiet_hours_disabled_by_default(monkeypatch):
    monkeypatch.delenv("QUIET_HOURS_IST", raising=False)
    night = ist_to_epoch(2026, 12, 21, 2, 0, 0)
    assert alerts.should_alert(EvaluateMemory(state="SAFE"), _decision("WATCH"), night) is True


def test_malformed_quiet_hours_env_is_ignored(monkeypatch):
    monkeypatch.setenv("QUIET_HOURS_IST", "not-a-window")
    night = ist_to_epoch(2026, 12, 21, 2, 0, 0)
    assert alerts.should_alert(EvaluateMemory(state="SAFE"), _decision("WATCH"), night) is True


def test_cooldown_handles_clock_skew_without_escalating_downgrade():
    mem = EvaluateMemory(state="AT_RISK", last_alert_state="AT_RISK", last_alert_at=5000.0)
    # now < lastAlertAt behaves like zero elapsed: downgrade suppressed, escalation allowed.
    assert alerts.alert_reason(mem, _decision("WATCH"), 4000.0) == "cooldown"
    assert alerts.alert_reason(mem, _decision("MISSED"), 4000.0) == "eligible"
